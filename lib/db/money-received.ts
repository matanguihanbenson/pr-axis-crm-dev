import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { MONEY_RECEIVED_RULE } from "@/lib/report-income";
import { query, type Result } from "./result";
import { refundFilter, refundRuleReady } from "./payment-refunds";

export type MoneyReceivedRow = {
  invoiceId: string | null;
  companyId: string | null;
  contactId: string | null;
  currency: string | null;
  paidOn: string;
  amountCents: number;
};

type RawRow = {
  amount_cents: number | string;
  paid_on: string;
  invoice:
    | { id: string; contact_id: string | null; company_id: string | null; currency: string | null }
    | Array<{ id: string; contact_id: string | null; company_id: string | null; currency: string | null }>
    | null;
};

function whole(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}

/**
 * The one read behind the money received rule: recorded payments on sent or
 * paid invoices, by the day they arrived. It reads every currency in the range,
 * so a caller can say in plain words that a second currency is not counted
 * instead of quietly adding it in.
 */
export async function readMoneyReceived(
  supabase: SupabaseClient,
  tenantId: string,
  options: { from: string; to: string },
): Promise<Result<MoneyReceivedRow[]>> {
  const result = await query<RawRow[]>(async () => {
    const request = await refundFilter(
      await refundRuleReady(supabase),
      supabase
      .from("customer_invoice_payments")
      .select(
        "amount_cents, paid_on, invoice:customer_invoices!inner(id, contact_id, company_id, tenant_id, state, currency)",
      )
      .eq("tenant_id", tenantId)
      .gte("paid_on", options.from)
      .lte("paid_on", options.to)
      .eq("invoice.tenant_id", tenantId)
      .in("invoice.state", [...MONEY_RECEIVED_RULE.states]),
    );
    return request;
  });
  if (!result.ok) return result;

  const rows: MoneyReceivedRow[] = [];
  for (const row of result.data) {
    const invoice = Array.isArray(row.invoice) ? row.invoice[0] : row.invoice;
    rows.push({
      invoiceId: invoice?.id ?? null,
      companyId: invoice?.company_id ?? null,
      contactId: invoice?.contact_id ?? null,
      currency: invoice?.currency ? invoice.currency.toUpperCase() : null,
      paidOn: row.paid_on,
      amountCents: whole(row.amount_cents),
    });
  }
  return { ok: true, data: rows };
}

export type CountedMoney = {
  /** The payments the business counts, all in one currency. */
  rows: MoneyReceivedRow[];
  totalCents: number;
  /** Codes of the currencies the business does not count, sorted. */
  otherCurrencies: string[];
};

/**
 * The business-currency filter for the money received rule. With no business
 * currency set nothing is counted, because a total across currencies is wrong.
 */
export function countedMoney(rows: MoneyReceivedRow[], currency: string | null): CountedMoney {
  const code = currency ? currency.toUpperCase() : null;
  const counted = code ? rows.filter((row) => row.currency === code) : [];
  const others = new Set<string>();
  for (const row of rows) {
    if (row.currency && row.currency !== code) others.add(row.currency);
  }
  return {
    rows: counted,
    totalCents: counted.reduce((sum, row) => sum + row.amountCents, 0),
    otherCurrencies: [...others].toSorted(),
  };
}

/** Payments per calendar month, keyed by YYYY-MM, from counted rows only. */
export function moneyByMonth(rows: MoneyReceivedRow[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = row.paidOn.slice(0, 7);
    totals.set(key, (totals.get(key) ?? 0) + row.amountCents);
  }
  return totals;
}
