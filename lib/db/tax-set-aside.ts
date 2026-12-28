import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { TAX_SET_ASIDE_KEY, storedTaxPercent, taxQuarterBounds } from "@/lib/tax-set-aside";
import { query, type Result } from "./result";
import { readModuleConfig } from "./module-config";
import { refundFilter, refundRuleReady } from "./payment-refunds";

/** The share the owner set, or null when the field is empty. */
export async function readTaxPercent(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<number | null>> {
  const config = await readModuleConfig(client, tenantId);
  if (!config.ok) return config;
  return { ok: true, data: storedTaxPercent(config.data[TAX_SET_ASIDE_KEY]) };
}

/** Money received in the window, one bounded read over the payments. */
export async function readReceivedCents(
  client: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
): Promise<Result<number>> {
  const rows = await query<Array<{ amount_cents: number }>>(async () => {
    const request = await refundFilter(
      await refundRuleReady(client),
      client
        .from("customer_invoice_payments")
        .select("amount_cents")
        .eq("tenant_id", tenantId)
        .gte("paid_on", window.from)
        .lte("paid_on", window.to),
    );
    return request;
  });
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.reduce((sum, row) => sum + Number(row.amount_cents ?? 0), 0),
  };
}

type QuarterPaymentRow = {
  amount_cents: number | string;
  paid_on: string;
  invoice:
    | { currency: string | null }
    | Array<{ currency: string | null }>
    | null;
};

export type ReceivedByQuarter = {
  quarters: number[];
  otherCurrencies: string[];
};

/**
 * Money received in each quarter of one year, in the business currency. One
 * bounded read; a payment in another currency is named, never added in.
 */
export async function readReceivedByQuarter(
  client: SupabaseClient,
  tenantId: string,
  year: number,
  currency: string | null,
): Promise<Result<ReceivedByQuarter>> {
  const first = taxQuarterBounds(year, 1);
  const last = taxQuarterBounds(year, 4);
  const rows = await query<QuarterPaymentRow[]>(async () => {
    const request = await refundFilter(
      await refundRuleReady(client),
      client
        .from("customer_invoice_payments")
        .select("amount_cents, paid_on, invoice:customer_invoices!inner(currency, tenant_id)")
        .eq("tenant_id", tenantId)
        .gte("paid_on", first.from)
        .lte("paid_on", last.to)
        .eq("invoice.tenant_id", tenantId),
    );
    return request;
  });
  if (!rows.ok) return rows;

  const code = (currency ?? "").toUpperCase();
  const quarters = [0, 0, 0, 0];
  const others = new Set<string>();
  for (const row of rows.data) {
    const invoice = Array.isArray(row.invoice) ? (row.invoice[0] ?? null) : row.invoice;
    const rowCurrency = (invoice?.currency ?? "").toUpperCase();
    const amount = Number(row.amount_cents ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (!code || rowCurrency !== code) {
      if (rowCurrency) others.add(rowCurrency);
      continue;
    }
    const month = Number(row.paid_on.slice(5, 7));
    const index = Number.isFinite(month) ? Math.floor((month - 1) / 3) : 0;
    quarters[Math.min(3, Math.max(0, index))] = (quarters[Math.min(3, Math.max(0, index))] ?? 0) + Math.round(amount);
  }
  return { ok: true, data: { quarters, otherCurrencies: [...others].toSorted() } };
}

