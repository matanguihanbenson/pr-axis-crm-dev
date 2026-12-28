import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { refundRuleReady } from "./payment-refunds";
import { query, type Result } from "./result";

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type RefundRow = {
  amount_cents: number | string;
  refunded_at: string | null;
  invoice: Joined<{ currency: string | null; tenant_id: string }>;
};

/**
 * The money that came back in one period, by currency, from one tenant-scoped
 * read. A database without the refund column answers an empty map, so the line
 * never shows and no read fails.
 */
export async function readRefundedByPeriod(
  client: SupabaseClient,
  tenantId: string,
  from: string,
  to: string,
): Promise<Result<Map<string, number>>> {
  const empty = new Map<string, number>();
  if (!(await refundRuleReady(client))) return { ok: true, data: empty };
  const result = await query<RefundRow[]>(() =>
    client
      .from("customer_invoice_payments")
      .select("amount_cents, refunded_at, invoice:customer_invoices!inner(currency, tenant_id)")
      .eq("tenant_id", tenantId)
      .eq("invoice.tenant_id", tenantId)
      .gte("refunded_at", `${from}T00:00:00.000Z`)
      .lte("refunded_at", `${to}T23:59:59.999Z`)
      .returns<RefundRow[]>(),
  );
  if (!result.ok) return result;
  const byCurrency = new Map<string, number>();
  for (const row of result.data) {
    const invoice = one(row.invoice);
    const code = (invoice?.currency ?? "").trim().toUpperCase();
    if (!code) continue;
    const amount = Number(row.amount_cents);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    byCurrency.set(code, (byCurrency.get(code) ?? 0) + Math.round(amount));
  }
  return { ok: true, data: byCurrency };
}
