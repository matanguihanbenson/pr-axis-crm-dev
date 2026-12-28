import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The one rule for a refunded payment: a row with `refunded_at` set is money
 * that went back, so no total counts it. The column ships with
 * `20261228230000_invoice_payment_refunds.sql`, and code reaches production
 * before that migration does, so the rule asks the database once whether the
 * column is there. A database without it reads the old way and never filters
 * on a column it does not have.
 */

export const PAYMENT_REFUND_COLUMN = "refunded_at";

let columnKnown: boolean | null = null;
let probe: Promise<boolean> | null = null;

/** True when the refund columns are present. Asked once per process. */
export async function refundRuleReady(client: SupabaseClient): Promise<boolean> {
  if (columnKnown !== null) return columnKnown;
  if (!probe) {
    probe = (async () => {
      try {
        const { error } = await client
          .from("customer_invoice_payments")
          .select(PAYMENT_REFUND_COLUMN)
          .limit(1);
        columnKnown = !error;
      } catch {
        columnKnown = false;
      }
      return columnKnown;
    })();
  }
  return probe;
}

/** Test seam: forget the probe result. */
export function resetRefundRuleProbe(): void {
  columnKnown = null;
  probe = null;
}

type Filterable<T> = {
  is(column: string, value: null): T;
};

/**
 * Applies the refund rule to one payments request. Callers pass the answer of
 * `refundRuleReady`, because a builder is a thenable and an `await` on one
 * unwraps it all the way to its response, which loses the builder.
 */
export function refundFilter<T>(ready: boolean, request: T): T {
  if (!ready) return request;
  const filterable = request as unknown as Filterable<T>;
  return filterable.is(PAYMENT_REFUND_COLUMN, null);
}

/**
 * The payments embed for an invoice select. A select that names a column the
 * database does not have fails, so the mark is asked for only when the probe
 * found the column.
 */
export async function paymentsEmbed(
  client: SupabaseClient,
  columns = "amount_cents",
): Promise<string> {
  const mark = (await refundRuleReady(client)) ? `, ${PAYMENT_REFUND_COLUMN}` : "";
  return `customer_invoice_payments(${columns}${mark})`;
}

/**
 * The same rule for a payment row that is already in memory: a refunded row
 * counts as nothing until job 2 lets the owner refund one.
 */
export function countsAsReceived(row: { refunded_at?: string | null }): boolean {
  return !row.refunded_at;
}

/** The same rule for a list of payment rows already in memory. */
export function receivedOnly<T>(rows: readonly T[] | null | undefined): T[] {
  return (rows ?? []).filter((row) => !(row as { refunded_at?: string | null }).refunded_at);
}
