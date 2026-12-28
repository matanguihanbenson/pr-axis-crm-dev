import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  businessDayIn,
  businessDayStartIso,
  dashboardDueLineWords,
  moneyMonthTotals,
  monthsFor,
  monthBounds,
  type MoneyMonthBar,
  type MoneyMonthInvoice,
  type MoneyMonthPayment,
} from "@/lib/money-month";
import { getMoneyAtAGlance } from "./money";
import { receivedOnly, refundFilter, refundRuleReady, paymentsEmbed } from "./payment-refunds";
import { query, type Result } from "./result";

type RawMonthInvoice = {
  state: string;
  issue_date: string;
  total_cents: number | string;
  currency: string | null;
  paid_by_payments: boolean | null;
  paid_at: string | null;
  payments: Array<{ amount_cents: number | string; refunded_at?: string | null }> | null;
};

type RawPayment = {
  amount_cents: number | string;
  paid_on: string;
  refunded_at?: string | null;
};

export type MoneyThisMonthInvoice = {
  id: string;
  number: string;
  customerName: string | null;
  owedCents: number;
  dueDate: string;
  dueWords: string;
  href: string;
};

export type MoneyThisMonth = {
  invoicedCents: number;
  paidCents: number;
  owedCents: number;
  hasInvoices: boolean;
  rows: MoneyThisMonthInvoice[];
  months: MoneyMonthBar[];
};

const INVOICE_STATES = new Set<MoneyMonthInvoice["state"]>(["draft", "sent", "paid", "void"]);

/**
 * One reading for the Money this month card. It reuses getMoneyAtAGlance for
 * still owed, whether any invoice exists, and the next three unpaid invoices,
 * then reads this month's invoices and the six-month payment rows for the
 * invoiced, paid and strip totals. Draft and void invoices and all amounts
 * are resolved by the shared pure money rules.
 */
/** The business's own zone, so a timestamp becomes the day the owner saw. */
async function readTenantTimeZone(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<string> {
  const { data } = await supabase
    .from("tenants")
    .select("timezone")
    .eq("id", tenantId)
    .maybeSingle<{ timezone: string | null }>();
  const zone = data?.timezone?.trim();
  return zone || "Asia/Manila";
}

export async function getMoneyThisMonth(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
  timeZone?: string,
): Promise<Result<MoneyThisMonth>> {
  const zone = timeZone ?? (await readTenantTimeZone(supabase, tenantId));
  const { monthStart, monthEnd } = monthBounds(today);
  const monthsRange = monthsFor(today);
  const sixMonthStart = monthsRange[0]?.startDate ?? `${today.slice(0, 7)}-01`;

  const [glance, monthInvoices, monthPayments] = await Promise.all([
    getMoneyAtAGlance(supabase, tenantId, today),
    query<RawMonthInvoice[]>(async () => {
      const payments = await paymentsEmbed(supabase);
      const { data, error } = await supabase
        .from("customer_invoices")
        .select(
          `state, issue_date, total_cents, currency, paid_by_payments, paid_at, payments:${payments}`,
        )
        .eq("tenant_id", tenantId)
        .or(
          `issue_date.gte.${sixMonthStart},paid_at.gte.${businessDayStartIso(sixMonthStart, zone)}`,
        );
      return { data: (data as RawMonthInvoice[] | null) ?? [], error };
    }),
    query<RawPayment[]>(async () => {
      const request = await refundFilter(
        await refundRuleReady(supabase),
        supabase
          .from("customer_invoice_payments")
          .select("amount_cents, paid_on")
          .eq("tenant_id", tenantId)
          .gte("paid_on", sixMonthStart)
          .lte("paid_on", today),
      );
      const { data, error } = await request;
      return { data: (data as RawPayment[] | null) ?? [], error };
    }),
  ]);
  if (!glance.ok) return glance;
  if (!monthInvoices.ok) return monthInvoices;
  if (!monthPayments.ok) return monthPayments;

  const invoices: MoneyMonthInvoice[] = monthInvoices.data.flatMap((row) => {
    if (!INVOICE_STATES.has(row.state as MoneyMonthInvoice["state"])) return [];
    const paidCents = receivedOnly(row.payments).reduce(
      (sum, payment) => sum + Number(payment.amount_cents ?? 0),
      0,
    );
    return [
      {
        state: row.state as MoneyMonthInvoice["state"],
        issueDate: row.issue_date,
        totalCents: Number(row.total_cents ?? 0),
        paidCents,
        paidByPayments: Boolean(row.paid_by_payments),
        // paid_at is a timestamp; the month rules need the business's own day.
        paidAt: businessDayIn(row.paid_at, zone),
        currency: row.currency,
      },
    ];
  });
  const payments: MoneyMonthPayment[] = monthPayments.data.map((row) => ({
    amountCents: Number(row.amount_cents ?? 0),
    paidOn: row.paid_on,
  }));
  const totals = moneyMonthTotals({ today, invoices, payments });

  return {
    ok: true,
    data: {
      invoicedCents: totals.invoicedCents,
      paidCents: totals.paidCents,
      owedCents: glance.data.owedCents,
      hasInvoices: glance.data.hasInvoices,
      rows: glance.data.rows.map((row) => ({
        id: row.id,
        number: row.number,
        customerName: row.customerName,
        owedCents: row.owedCents,
        dueDate: row.dueDate,
        dueWords: dashboardDueLineWords(today, row.dueDate),
        href: row.href,
      })),
      months: totals.months,
    },
  };
}
