import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import type { InvoicePaymentMethod } from "@/lib/invoice-words";
import { paymentMethodWords } from "@/lib/payment-list";
import { PAYMENT_REFUND_COLUMN, refundRuleReady } from "./payment-refunds";
import { query, type Result } from "./result";

/**
 * The refund writes. The refund rule in `payment-refunds.ts` decides what
 * counts as received; this module is the only place that marks a payment and
 * the only place that clears the mark. A database without the refund columns
 * answers `refundsOff`, so the screens ask first and never show a raw error.
 */

export type PaymentRefundRow = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  amountCents: number;
  currency: string;
  paidOn: string;
  method: InvoicePaymentMethod;
  methodWords: string;
  note: string | null;
  recordedBy: string | null;
  recordedByName: string | null;
  clientName: string | null;
  refundedOn: string | null;
  refundReason: string | null;
  refundedBy: string | null;
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

/** True when the refund columns are in the database, so a press may be offered. */
export async function refundsOff(client: SupabaseClient): Promise<boolean> {
  return !(await refundRuleReady(client));
}

async function refundColumns(client: SupabaseClient): Promise<string> {
  if (!(await refundRuleReady(client))) return "";
  return `, ${PAYMENT_REFUND_COLUMN}, refund_reason, refunded_by`;
}

type RawPaymentRow = {
  id: string;
  invoice_id: string;
  amount_cents: number | string;
  paid_on: string;
  method: string;
  note: string | null;
  recorded_by: string | null;
  refunded_at?: string | null;
  refund_reason?: string | null;
  refunded_by?: string | null;
  invoice:
    | {
        number: string;
        currency: string | null;
        contact: Joined<{ name: string | null }>;
        company: Joined<{ name: string | null }>;
      }
    | Array<{
        number: string;
        currency: string | null;
        contact: Joined<{ name: string | null }>;
        company: Joined<{ name: string | null }>;
      }>
    | null;
};

const PAYMENT_ROW_SELECT =
  "id, invoice_id, amount_cents, paid_on, method, note, recorded_by";

function toRow(row: RawPaymentRow): PaymentRefundRow {
  const invoice = one(row.invoice);
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    invoiceNumber: invoice?.number ?? "",
    amountCents: Number(row.amount_cents),
    currency: invoice?.currency ?? "USD",
    paidOn: row.paid_on,
    method: row.method as InvoicePaymentMethod,
    methodWords: paymentMethodWords(row.method),
    note: row.note,
    recordedBy: row.recorded_by,
    recordedByName: null,
    clientName: one(invoice?.contact ?? null)?.name ?? one(invoice?.company ?? null)?.name ?? null,
    refundedOn: row.refunded_at ?? null,
    refundReason: row.refund_reason ?? null,
    refundedBy: row.refunded_by ?? null,
  };
}

/** One payment of this business, with its invoice and its client. */
export async function getPaymentForRefund(
  client: SupabaseClient,
  tenantId: string,
  paymentId: string,
): Promise<Result<PaymentRefundRow | null>> {
  const extra = await refundColumns(client);
  const result = await query<RawPaymentRow | null>(() =>
    client
      .from("customer_invoice_payments")
      .select(
        `${PAYMENT_ROW_SELECT}${extra}, invoice:customer_invoices!inner(number, currency, contact:contacts(name), company:companies(name))`,
      )
      .eq("tenant_id", tenantId)
      .eq("id", paymentId)
      .returns<RawPaymentRow>()
      .maybeSingle(),
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data ? toRow(result.data) : null };
}

/**
 * The refund day and reason a payment already carries, for the rows on screen.
 * A database without the columns answers nothing, so the list simply has no mark.
 */
export async function attachRefundMarks(
  client: SupabaseClient,
  tenantId: string,
  paymentIds: readonly string[],
): Promise<Map<string, string>> {
  const marks = new Map<string, string>();
  if (paymentIds.length === 0) return marks;
  if (!(await refundRuleReady(client))) return marks;
  const result = await query<Array<{ id: string; refunded_at: string | null }>>(() =>
    client
      .from("customer_invoice_payments")
      .select(`id, ${PAYMENT_REFUND_COLUMN}`)
      .eq("tenant_id", tenantId)
      .in("id", [...paymentIds])
      .not(PAYMENT_REFUND_COLUMN, "is", null)
      .returns<Array<{ id: string; refunded_at: string | null }>>(),
  );
  if (!result.ok) return marks;
  for (const row of result.data) {
    if (row.refunded_at) marks.set(row.id, row.refunded_at);
  }
  return marks;
}

/** The day the money went back, kept at noon so it never slips a day. */
export function refundInstant(day: string): string {
  return `${day}T12:00:00.000Z`;
}

/**
 * Marks one payment at full amount. The update carries the tenant id and asks
 * for a row that is not refunded yet, so two presses cannot refund it twice.
 */
export async function markPaymentRefunded(
  client: SupabaseClient,
  tenantId: string,
  paymentId: string,
  input: { day: string; reason: string | null; userId: string },
): Promise<Result<{ changed: boolean }>> {
  if (!(await refundRuleReady(client))) {
    return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: { reason: "refunds off" } }) };
  }
  const result = await query<Array<{ id: string; invoice_id: string }>>(async () => {
    const { data, error } = await client
      .from("customer_invoice_payments")
      .update({
        refunded_at: refundInstant(input.day),
        refund_reason: input.reason,
        refunded_by: input.userId,
      })
      .eq("tenant_id", tenantId)
      .eq("id", paymentId)
      .is("refunded_at", null)
      .select("id, invoice_id");
    return { data: (data as Array<{ id: string; invoice_id: string }> | null) ?? [], error };
  });
  if (!result.ok) return result;
  return { ok: true, data: { changed: result.data.length === 1 } };
}

/** Puts the payment back to received and clears the mark with its reason and user. */
export async function undoPaymentRefund(
  client: SupabaseClient,
  tenantId: string,
  paymentId: string,
): Promise<Result<{ changed: boolean }>> {
  if (!(await refundRuleReady(client))) {
    return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: { reason: "refunds off" } }) };
  }
  const result = await query<Array<{ id: string }>>(async () => {
    const { data, error } = await client
      .from("customer_invoice_payments")
      .update({ refunded_at: null, refund_reason: null, refunded_by: null })
      .eq("tenant_id", tenantId)
      .eq("id", paymentId)
      .not("refunded_at", "is", null)
      .select("id");
    return { data: (data as Array<{ id: string }> | null) ?? [], error };
  });
  if (!result.ok) return result;
  return { ok: true, data: { changed: result.data.length === 1 } };
}
