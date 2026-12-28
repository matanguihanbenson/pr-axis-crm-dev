import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { paymentMethodWords } from "@/lib/payment-list";
import type { PaymentListRow } from "./customer-payments";
import { refundFilter, refundRuleReady } from "./payment-refunds";
import { query, type Result } from "./result";

type Relation = { number: string; currency: string; contact: Joined; company: Joined } | null;
type Joined = { name: string | null } | { name: string | null }[] | null;

function one<T>(value: Joined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? ((value[0] as T) ?? null) : (value as T);
}

type Row = {
  id: string;
  invoice_id: string;
  amount_cents: number | string;
  paid_on: string;
  method: string;
  note: string | null;
  recorded_by: string | null;
  created_at: string;
  invoice: Relation;
};

export type BiggestPayments = {
  rows: PaymentListRow[];
  count: number;
  totalCents: number;
};

const BIGGEST_LIMIT = 200;

/**
 * The payments page ordered by amount, biggest first. The page's other order
 * comes from `list_payments_page`, which always sorts by day, so this one direct
 * tenant-scoped read serves only this order. It is bounded, and the money total
 * covers the rows it reads.
 */
export async function readPaymentsBiggest(
  supabase: SupabaseClient,
  tenantId: string,
  options: { currency: string; page: number; pageSize: number; contactId?: string },
): Promise<Result<BiggestPayments>> {
  const result = await query<Row[]>(async () => {
    let request = supabase
      .from("customer_invoice_payments")
      .select(
        `id, invoice_id, amount_cents, paid_on, method, note, recorded_by, created_at, invoice:customer_invoices${options.contactId ? "!inner" : ""}(number, currency, contact:contacts(name), company:companies(name))`,
      )
      .eq("tenant_id", tenantId);
    if (options.contactId) request = request.eq("invoice.contact_id", options.contactId);
    // Awaiting a PostgREST builder unwraps it to its response type; the builder
    // is what comes back, so the cast restores it.
    const filtered = refundFilter(await refundRuleReady(supabase), request);
    return filtered
      .order("amount_cents", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(BIGGEST_LIMIT)
      .returns<Row[]>();
  });
  if (!result.ok) return result;

  const code = options.currency.toUpperCase();
  let totalCents = 0;
  const rows: PaymentListRow[] = [];
  for (const row of result.data) {
    const invoice = row.invoice ?? null;
    const rowCode = (invoice?.currency ?? "").trim().toUpperCase();
    if (rowCode !== code) continue;
    const amountCents = Math.max(Number(row.amount_cents), 0);
    totalCents += amountCents;
    rows.push({
      id: row.id,
      invoiceId: row.invoice_id,
      invoiceNumber: invoice?.number ?? "Unknown invoice",
      amountCents,
      currency: rowCode,
      paidOn: row.paid_on,
      method: row.method as PaymentListRow["method"],
      methodWords: paymentMethodWords(row.method),
      note: row.note,
      reference: null,
      recordedBy: row.recorded_by,
      recordedByName: null,
      createdAt: row.created_at,
      contactName: one<{ name: string | null }>(invoice?.contact ?? null)?.name ?? null,
      companyName: one<{ name: string | null }>(invoice?.company ?? null)?.name ?? null,
    });
  }

  const offset = (options.page - 1) * options.pageSize;
  return {
    ok: true,
    data: {
      rows: rows.slice(offset, offset + options.pageSize),
      count: rows.length,
      totalCents,
    },
  };
}
