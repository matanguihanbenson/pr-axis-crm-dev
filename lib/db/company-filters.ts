import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { query, type Result } from "./result";

export type CompanyOwed = {
  /** Company id to owed cents, in the business currency only. */
  byCompany: Map<string, number>;
  totalCents: number;
  /** Codes of the currencies the business does not count, sorted. */
  otherCurrencies: string[];
};

type InvoiceRow = {
  company_id: string | null;
  currency: string | null;
  total_cents: number | string;
  payments: Array<{ amount_cents: number | string; refunded_at?: string | null }> | null;
};

/**
 * Every company's sent invoices with a balance, in one tenant-scoped read. The
 * rule is the app's own: a sent invoice owes its total minus the payments
 * recorded against it, floored at zero, and another currency is named, never
 * added in. Nothing here runs per company.
 */
export async function readCompanyOwed(
  supabase: SupabaseClient,
  tenantId: string,
  currency: string | null,
): Promise<Result<CompanyOwed>> {
  const payments = await paymentsEmbed(supabase);
  const result = await query<InvoiceRow[]>(() =>
    supabase
      .from("customer_invoices")
      .select(`company_id, currency, total_cents, payments:${payments}`)
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("state", "sent")
      .not("company_id", "is", null)
      .returns<InvoiceRow[]>(),
  );
  if (!result.ok) return result;

  const code = currency ? currency.toUpperCase() : null;
  const byCompany = new Map<string, number>();
  const others = new Set<string>();
  let totalCents = 0;
  for (const row of result.data) {
    const rowCode = (row.currency ?? "").toUpperCase();
    if (rowCode !== code) {
      if (rowCode) others.add(rowCode);
      continue;
    }
    if (!row.company_id) continue;
    const paid = receivedOnly(row.payments).reduce(
      (sum, payment) => sum + Number(payment.amount_cents),
      0,
    );
    const owed = Math.max(Number(row.total_cents) - paid, 0);
    if (!Number.isFinite(owed) || owed <= 0) continue;
    byCompany.set(row.company_id, (byCompany.get(row.company_id) ?? 0) + owed);
    totalCents += owed;
  }
  return { ok: true, data: { byCompany, totalCents, otherCurrencies: [...others].toSorted() } };
}

/** The newest activity for anyone at each company, in one tenant-scoped read. */
export async function readCompanyLastActivity(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Map<string, string | null>>> {
  const result = await query<Array<{ company_id: string | null; last_activity_at: string | null }>>(
    () =>
      supabase
        .from("contacts")
        .select("company_id, last_activity_at")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .not("company_id", "is", null),
  );
  if (!result.ok) return result;
  const newest = new Map<string, string | null>();
  for (const row of result.data) {
    if (!row.company_id) continue;
    const current = newest.get(row.company_id) ?? null;
    if (!current || (row.last_activity_at && row.last_activity_at > current)) {
      newest.set(row.company_id, row.last_activity_at ?? current);
    }
  }
  return { ok: true, data: newest };
}

/** The day 30 days before today, as YYYY-MM-DD. */
export function quietCutoff(today: string): string {
  const date = new Date(`${today}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return today;
  date.setUTCDate(date.getUTCDate() - 30);
  return date.toISOString().slice(0, 10);
}

/** Every active company id, so a filter can name the ones with no person. */
export async function readCompanyIds(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<string[]>> {
  const result = await query<Array<{ id: string }>>(() =>
    supabase
      .from("companies")
      .select("id")
      .eq("tenant_id", tenantId)
      .is("archived_at", null)
      .limit(500),
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.map((row) => row.id) };
}
