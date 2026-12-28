import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { PayLatePayment } from "@/lib/pay-late";
import { withoutRefunded } from "./payment-refunds";
import { query, type Result } from "./result";

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type RawPayment = {
  paid_on: string;
  invoice:
    | {
        due_date: string;
        currency: string | null;
        contact_id: string | null;
        contact: Joined<{ name: string | null }>;
        company: Joined<{ name: string | null }>;
      }
    | Array<{
        due_date: string;
        currency: string | null;
        contact_id: string | null;
        contact: Joined<{ name: string | null }>;
        company: Joined<{ name: string | null }>;
      }>
    | null;
};

/**
 * Payments recorded in the range, with the due day of the invoice each one
 * settles. The one refund rule is applied by `withoutRefunded`, so money that
 * came back is never counted as paid.
 */
export async function readPayLatePayments(
  supabase: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
  currency: string | null,
): Promise<Result<PayLatePayment[]>> {
  const result = await query<RawPayment[]>(async () => {
    const request = supabase
      .from("customer_invoice_payments")
      .select(
        "paid_on, invoice:customer_invoices!inner(due_date, currency, contact_id, contact:contacts(name), company:companies(name))",
      )
      .eq("tenant_id", tenantId)
      .eq("invoice.tenant_id", tenantId)
      .gte("paid_on", window.from)
      .lte("paid_on", window.to);
    const filtered = (await withoutRefunded(supabase, request)) as unknown as typeof request;
    return filtered.limit(2000).returns<RawPayment[]>();
  });
  if (!result.ok) return result;

  const code = (currency ?? "").trim().toUpperCase();
  const rows: PayLatePayment[] = [];
  for (const row of result.data) {
    const invoice = one(row.invoice);
    if (!invoice) continue;
    if (code && (invoice.currency ?? "").trim().toUpperCase() !== code) continue;
    rows.push({
      contactId: invoice.contact_id,
      clientName:
        one(invoice.contact)?.name?.trim() || one(invoice.company)?.name?.trim() || null,
      paidOn: row.paid_on,
      dueDate: invoice.due_date,
    });
  }
  return { ok: true, data: rows };
}
