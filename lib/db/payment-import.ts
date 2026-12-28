import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { invoicePaidCents } from "@/lib/money-paid";
import type { ImportInvoiceOption } from "@/lib/payment-import";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { query, type Result } from "./result";

export const IMPORT_INVOICE_LIMIT = 500;

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type RawOpenInvoice = {
  id: string;
  number: string;
  currency: string | null;
  total_cents: number | string;
  issue_date: string;
  contact: Joined<{ name: string | null }>;
  company: Joined<{ name: string | null }>;
  payments: Array<{ amount_cents: number | string; refunded_at?: string | null }> | null;
};

/**
 * The invoices that still owe money, oldest issue day first, from one read.
 * A refunded payment is money that came back, so it is not paid money here.
 */
export async function listOpenInvoicesForImport(
  client: SupabaseClient,
  tenantId: string,
  currency: string | null,
): Promise<Result<ImportInvoiceOption[]>> {
  const embed = await paymentsEmbed(client, "amount_cents");
  const result = await query<RawOpenInvoice[]>(() =>
    client
      .from("customer_invoices")
      .select(
        `id, number, currency, total_cents, issue_date, contact:contacts(name), company:companies(name), payments:${embed}`,
      )
      .eq("tenant_id", tenantId)
      .eq("state", "sent")
      .order("issue_date", { ascending: true })
      .order("number", { ascending: true })
      .limit(IMPORT_INVOICE_LIMIT)
      .returns<RawOpenInvoice[]>(),
  );
  if (!result.ok) return result;

  const wanted = (currency ?? "").trim().toUpperCase();
  const rows: ImportInvoiceOption[] = [];
  for (const row of result.data) {
    const code = (row.currency ?? "").trim().toUpperCase() || "USD";
    if (wanted && code !== wanted) continue;
    const totalCents = Math.round(Number(row.total_cents) || 0);
    const paidCents = receivedOnly(row.payments).reduce((sum, payment) => {
      const amount = Number(payment.amount_cents);
      return Number.isFinite(amount) && amount > 0 ? sum + Math.round(amount) : sum;
    }, 0);
    const owedCents = Math.max(totalCents - invoicePaidCents({ state: "sent", totalCents, paidCents }), 0);
    if (owedCents <= 0) continue;
    rows.push({
      id: row.id,
      number: row.number,
      clientName: one(row.contact)?.name ?? one(row.company)?.name ?? null,
      currency: code,
      owedCents,
      issueDate: row.issue_date,
    });
  }
  return { ok: true, data: rows };
}
