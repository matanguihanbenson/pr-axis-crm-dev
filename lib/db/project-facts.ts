import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { invoiceOverdueDaysFor, type CustomerInvoiceState } from "@/lib/invoice-words";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { query, type Result } from "./result";

export type ProjectOwedFact = { count: number; cents: number; oldestDays: number };

export type ProjectOwed = {
  byCompany: Map<string, ProjectOwedFact>;
  totalCents: number;
  otherCurrencies: string[];
};

type InvoiceRow = {
  id: string;
  company_id: string | null;
  due_date: string;
  state: CustomerInvoiceState;
  total_cents: number | string;
  currency: string;
  payments: Array<{ amount_cents: number | string; refunded_at?: string | null }> | null;
};

/** Owed facts for the page's client companies, in one tenant-scoped read. */
export async function readProjectOwed(
  supabase: SupabaseClient,
  tenantId: string,
  currency: string | null,
  companyIds: readonly string[] | null,
  today: string,
): Promise<Result<ProjectOwed>> {
  const byCompany = new Map<string, ProjectOwedFact>();
  const otherCurrencies = new Set<string>();
  if (companyIds && companyIds.length === 0) {
    return { ok: true, data: { byCompany, totalCents: 0, otherCurrencies: [] } };
  }

  const payments = await paymentsEmbed(supabase);
  let request = supabase
    .from("customer_invoices")
    .select(`id, company_id, due_date, state, total_cents, currency, payments:${payments}`)
    .eq("tenant_id", tenantId)
    .eq("state", "sent")
    .not("company_id", "is", null);
  if (companyIds) request = request.in("company_id", [...companyIds]);
  const result = await query<InvoiceRow[]>(() => request.limit(500).returns<InvoiceRow[]>());
  if (!result.ok) return result;

  const code = currency ? currency.toUpperCase() : null;
  let totalCents = 0;
  for (const row of result.data) {
    const rowCode = (row.currency ?? "").toUpperCase();
    if (rowCode !== code) {
      if (rowCode) otherCurrencies.add(rowCode);
      continue;
    }
    if (!row.company_id) continue;
    const paid = receivedOnly(row.payments).reduce(
      (sum, payment) => sum + Number(payment.amount_cents),
      0,
    );
    const owed = Math.max(Number(row.total_cents) - paid, 0);
    const daysLate = invoiceOverdueDaysFor(row.state, row.due_date, owed, today);
    if (daysLate === null) continue;
    const fact = byCompany.get(row.company_id) ?? { count: 0, cents: 0, oldestDays: 0 };
    fact.count += 1;
    fact.cents += owed;
    fact.oldestDays = Math.max(fact.oldestDays, daysLate);
    byCompany.set(row.company_id, fact);
    totalCents += owed;
  }

  return {
    ok: true,
    data: { byCompany, totalCents, otherCurrencies: [...otherCurrencies].toSorted() },
  };
}
