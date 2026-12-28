import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { RangePayment } from "@/lib/range-payments";
import { refundFilter, refundRuleReady } from "./payment-refunds";
import { query, type Result } from "./result";

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type RawPayment = {
  paid_on: string;
  amount_cents: number | string;
  invoice:
    | {
        due_date: string;
        currency: string | null;
        contact_id: string | null;
        company_id: string | null;
        contact: Joined<{ name: string | null }>;
        company: Joined<{ name: string | null }>;
      }
    | Array<{
        due_date: string;
        currency: string | null;
        contact_id: string | null;
        company_id: string | null;
        contact: Joined<{ name: string | null }>;
        company: Joined<{ name: string | null }>;
      }>
    | null;
};

/**
 * Payments recorded in the range, with the client and the due day of the
 * invoice each one settles. `refundFilter` is the one refund rule, so money
 * that came back is never counted as money received.
 */
export async function readRangePayments(
  supabase: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
  currency: string | null,
): Promise<Result<RangePayment[]>> {
  const result = await query<RawPayment[]>(async () => {
    const request = supabase
      .from("customer_invoice_payments")
      .select(
        "paid_on, amount_cents, invoice:customer_invoices!inner(due_date, currency, contact_id, company_id, contact:contacts(name), company:companies(name))",
      )
      .eq("tenant_id", tenantId)
      .eq("invoice.tenant_id", tenantId)
      .gte("paid_on", window.from)
      .lte("paid_on", window.to);
    const filtered = refundFilter(await refundRuleReady(supabase), request);
    return filtered.limit(2000).returns<RawPayment[]>();
  });
  if (!result.ok) return result;

  const code = (currency ?? "").trim().toUpperCase();
  const rows: RangePayment[] = [];
  for (const row of result.data) {
    const invoice = one(row.invoice);
    if (!invoice) continue;
    const invoiceCurrency = (invoice.currency ?? "").trim().toUpperCase();
    if (code && invoiceCurrency !== code) continue;
    const amount = Math.round(Number(row.amount_cents));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    rows.push({
      contactId: invoice.contact_id,
      companyId: invoice.company_id,
      clientName:
        one(invoice.contact)?.name?.trim() || one(invoice.company)?.name?.trim() || null,
      paidOn: row.paid_on,
      dueDate: invoice.due_date,
      amountCents: amount,
      currency: invoiceCurrency || code,
    });
  }
  return { ok: true, data: rows };
}
