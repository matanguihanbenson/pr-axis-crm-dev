import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { refundRuleReady } from "./payment-refunds";
import { profileNames } from "./profile-names";
import { query, type Result } from "./result";

export const REFUND_ROW_LIMIT = 200;
export const REFUND_EXPORT_LIMIT = 5000;

export type RefundListRow = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  clientName: string | null;
  amountCents: number;
  currency: string;
  /** The business day the money went back, `YYYY-MM-DD`. */
  refundedOn: string;
  reason: string | null;
  refundedByName: string | null;
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type RawRefundRow = {
  id: string;
  amount_cents: number | string;
  refunded_at: string;
  refund_reason: string | null;
  refunded_by: string | null;
  invoice:
    | {
        id: string;
        number: string;
        currency: string | null;
        contact: Joined<{ name: string | null }>;
        company: Joined<{ name: string | null }>;
      }
    | Array<{
        id: string;
        number: string;
        currency: string | null;
        contact: Joined<{ name: string | null }>;
        company: Joined<{ name: string | null }>;
      }>
    | null;
};

/**
 * The refunded payments of one business, newest refund first, with the client
 * and the invoice each one came from. A database without the refund column
 * answers `off`, so the page shows its plain line instead of an error.
 */
const REFUND_SELECT =
  "id, amount_cents, refunded_at, refund_reason, refunded_by, invoice:customer_invoices!inner(id, number, currency, contact:contacts(name), company:companies(name))";

type RefundQuery = { from: string; to: string };

function rangedRequest(
  client: SupabaseClient,
  tenantId: string,
  range: RefundQuery,
  count = false,
) {
  const base = client
    .from("customer_invoice_payments")
    .select(REFUND_SELECT, count ? { count: "exact" } : undefined)
    .eq("tenant_id", tenantId)
    .not("refunded_at", "is", null);
  return range.from && range.to
    ? base
        .gte("refunded_at", `${range.from}T00:00:00.000Z`)
        .lte("refunded_at", `${range.to}T23:59:59.999Z`)
    : base;
}

async function toRows(
  client: SupabaseClient,
  rows: RawRefundRow[],
): Promise<RefundListRow[]> {
  const names = await profileNames(
    rows.map((row) => row.refunded_by).filter((id): id is string => Boolean(id)),
  );
  const out: RefundListRow[] = [];
  for (const row of rows) {
    const invoice = one(row.invoice);
    const amount = Number(row.amount_cents);
    const day = typeof row.refunded_at === "string" ? row.refunded_at.slice(0, 10) : "";
    if (!invoice || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    out.push({
      id: row.id,
      invoiceId: invoice.id,
      invoiceNumber: invoice.number,
      clientName: one(invoice.contact)?.name ?? one(invoice.company)?.name ?? null,
      amountCents: Math.round(amount),
      currency: (invoice.currency ?? "").trim().toUpperCase() || "USD",
      refundedOn: day,
      reason: row.refund_reason?.trim() || null,
      refundedByName: row.refunded_by
        ? names.get(row.refunded_by)?.trim() || null
        : null,
    });
  }
  void client;
  return out;
}

export async function listRefundRows(
  client: SupabaseClient,
  tenantId: string,
  range: RefundQuery,
  options: { page?: number } = {},
): Promise<Result<{ off: boolean; rows: RefundListRow[]; total: number }>> {
  if (!(await refundRuleReady(client))) {
    return { ok: true, data: { off: true, rows: [], total: 0 } };
  }

  const page = Math.min(20, Math.max(1, Math.trunc(options.page ?? 1)));
  const result = await query<{ count: number | null } & RawRefundRow[]>(() =>
    rangedRequest(client, tenantId, range, true)
      .order("refunded_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(page * REFUND_ROW_LIMIT)
      .returns<{ count: number | null } & RawRefundRow[]>(),
  );
  if (!result.ok) return result;
  const rows = await toRows(client, result.data);
  const total = Math.max(rows.length, Number(result.data.count ?? rows.length));
  return { ok: true, data: { off: false, rows, total } };
}

/** Every refund of the range for the CSV, newest first. */
export async function listRefundRowsForExport(
  client: SupabaseClient,
  tenantId: string,
  range: RefundQuery,
): Promise<Result<{ off: boolean; rows: RefundListRow[] }>> {
  if (!(await refundRuleReady(client))) return { ok: true, data: { off: true, rows: [] } };
  const result = await query<RawRefundRow[]>(() =>
    rangedRequest(client, tenantId, range)
      .order("refunded_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(REFUND_EXPORT_LIMIT)
      .returns<RawRefundRow[]>(),
  );
  if (!result.ok) return result;
  return { ok: true, data: { off: false, rows: await toRows(client, result.data) } };
}
