import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { query, type Result } from "./result";

export type DueSoon = { count: number; cents: number; otherCurrencies: string[] };

/** Sent invoices that fall due in the next seven days, in one tenant-scoped read. */
export async function readInvoiceDueSoon(
  supabase: SupabaseClient,
  tenantId: string,
  currency: string | null,
  today: string,
  through: string,
): Promise<Result<DueSoon>> {
  const result = await query<
    Array<{ currency: string; total_cents: number | string; payments: Array<{ amount_cents: number | string; refunded_at?: string | null }> | null }>
  >(async () => {
    const payments = await paymentsEmbed(supabase);
    return supabase
      .from("customer_invoices")
      .select(`currency, total_cents, payments:${payments}`)
      .eq("tenant_id", tenantId)
      .eq("state", "sent")
      .gte("due_date", today)
      .lte("due_date", through)
      .limit(500)
      .returns<
        Array<{ currency: string; total_cents: number | string; payments: Array<{ amount_cents: number | string; refunded_at?: string | null }> | null }>
      >();
  });
  if (!result.ok) return result;

  const code = currency ? currency.toUpperCase() : null;
  let count = 0;
  let cents = 0;
  const others = new Set<string>();
  for (const row of result.data) {
    const rowCode = (row.currency ?? "").toUpperCase();
    if (rowCode !== code) {
      if (rowCode) others.add(rowCode);
      continue;
    }
    const paid = receivedOnly(row.payments).reduce(
      (sum, payment) => sum + Number(payment.amount_cents),
      0,
    );
    const owed = Math.max(Number(row.total_cents) - paid, 0);
    if (owed <= 0) continue;
    count += 1;
    cents += owed;
  }
  return { ok: true, data: { count, cents, otherCurrencies: [...others].toSorted() } };
}
