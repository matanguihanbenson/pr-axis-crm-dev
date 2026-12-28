import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Result } from "./result";
import { query } from "./result";
import { refundRuleReady } from "./payment-refunds";
import { refundInPeriod } from "@/lib/refund-period";
import { getTimeByClient } from "./reports-time-clients";
import { readTaxPercent } from "./tax-set-aside";
import {
  monthPageInstants,
  monthPageTaxCents,
  type MonthPageClient,
  type MonthPageFacts,
  type MonthPageMonth,
} from "@/lib/month-page";

type InvoiceRow = {
  state: string;
  issue_date: string;
  total_cents: number | string;
  currency: string | null;
  payments: Array<{ amount_cents: number | string }> | null;
};

type PaymentRow = {
  amount_cents: number | string;
  paid_on: string;
  refunded_at?: string | null;
  invoice:
    | {
        contact_id: string | null;
        currency: string | null;
        state: string;
        contact: { name: string } | Array<{ name: string }> | null;
      }
    | Array<{
        contact_id: string | null;
        currency: string | null;
        state: string;
        contact: { name: string } | Array<{ name: string }> | null;
      }>
    | null;
};

type ExpenseRow = { amount_cents: number | string; currency: string | null };

const SENT_OR_PAID = new Set(["sent", "paid"]);

function whole(value: unknown): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function one<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function sameCurrency(value: string | null | undefined, currency: string | null): boolean {
  if (!currency) return false;
  return (value ?? "").toUpperCase() === currency.toUpperCase();
}

/**
 * The month's figures, one bounded read each. A missing figure is zero, so a
 * month with no work still makes a full page.
 */
export async function getMonthPageFacts(
  supabase: SupabaseClient,
  tenant: {
    id: string;
    business_name: string;
    currency_code: string | null;
    timezone: string | null;
    hourly_rate_cents: number | null;
  },
  month: MonthPageMonth,
  madeOn: string,
): Promise<Result<MonthPageFacts>> {
  const currency = tenant.currency_code;
  const instants = monthPageInstants(month, tenant.timezone ?? "Asia/Manila");
  const refundReady = await refundRuleReady(supabase);

  const [invoices, payments, expenses, time, taxPercent] = await Promise.all([
    query<InvoiceRow[]>(() =>
      supabase
        .from("customer_invoices")
        .select("state, issue_date, total_cents, currency, payments:customer_invoice_payments(amount_cents)")
        .eq("tenant_id", tenant.id)
        .gte("issue_date", month.from)
        .lte("issue_date", month.to),
    ),
        // One read carries both questions: what arrived this month, and what came
    // back this month. A payment received in October and refunded in November
    // is read here for November only.
    query<PaymentRow[]>(() => {
      const base = supabase
        .from("customer_invoice_payments")
        .select(
          `amount_cents, paid_on${refundReady ? ", refunded_at" : ""}, invoice:customer_invoices!inner(contact_id, currency, state, tenant_id, contact:contacts(name))`,
        )
        .eq("tenant_id", tenant.id)
        .eq("invoice.tenant_id", tenant.id);
      const request = refundReady
        ? base.or(
            `and(paid_on.gte.${month.from},paid_on.lte.${month.to}),and(refunded_at.gte.${month.from}T00:00:00.000Z,refunded_at.lte.${month.to}T23:59:59.999Z)`,
          )
        : base.gte("paid_on", month.from).lte("paid_on", month.to);
      return request.returns<PaymentRow[]>();
    }),
    query<ExpenseRow[]>(() =>
      supabase
        .from("expenses")
        .select("amount_cents, currency")
        .eq("tenant_id", tenant.id)
        .gte("spent_on", month.from)
        .lte("spent_on", month.to),
    ),
    getTimeByClient(
      supabase,
      tenant.id,
      { from: month.from, to: month.to },
      { hourlyRateCents: tenant.hourly_rate_cents, currency },
    ),
    readTaxPercent(supabase, tenant.id),
  ]);
  if (!invoices.ok) return invoices;
  if (!payments.ok) return payments;
  if (!expenses.ok) return expenses;
  if (!time.ok) return time;
  if (!taxPercent.ok) return taxPercent;

  let invoicedCents = 0;
  let owedCents = 0;
  for (const row of invoices.data) {
    if (!SENT_OR_PAID.has(row.state) || !sameCurrency(row.currency, currency)) continue;
    const total = whole(row.total_cents);
    invoicedCents += total;
    if (row.state === "sent") {
      const paid = (row.payments ?? []).reduce((sum, payment) => sum + whole(payment.amount_cents), 0);
      owedCents += Math.max(total - paid, 0);
    }
  }

  let receivedCents = 0;
  let refundedCents = 0;
  const byClient = new Map<string, number>();
  for (const row of payments.data) {
    const invoice = one(row.invoice);
    if (!invoice || !SENT_OR_PAID.has(invoice.state) || !sameCurrency(invoice.currency, currency)) continue;
    const cents = whole(row.amount_cents);
    if (cents === 0) continue;
    const backInMonth = refundInPeriod(row.refunded_at, month.from, month.to);
    if (backInMonth) refundedCents += cents;
    if (row.refunded_at || !(row.paid_on >= month.from && row.paid_on <= month.to)) continue;
    receivedCents += cents;
    const name = one(invoice.contact)?.name?.trim() || "";
    const key = invoice.contact_id ?? `none:${name}`;
    byClient.set(key, (byClient.get(key) ?? 0) + cents);
  }
  const names = new Map<string, string>();
  for (const row of payments.data) {
    const invoice = one(row.invoice);
    const name = invoice ? one(invoice.contact)?.name?.trim() : null;
    if (invoice?.contact_id && name) names.set(invoice.contact_id, name);
  }
  const clients: MonthPageClient[] = [...byClient.entries()]
    .map(([key, cents]) => ({ name: names.get(key) ?? "", cents }))
    .sort((left, right) => right.cents - left.cents || left.name.localeCompare(right.name))
    .slice(0, 3)
    .map((row) => ({ name: row.name, cents: row.cents }));

  const expensesCents = expenses.data.reduce(
    (sum, row) => (sameCurrency(row.currency, currency) ? sum + whole(row.amount_cents) : sum),
    0,
  );
  const timeValueCents = time.data.rows.reduce(
    (sum, row) => sum + (row.valueCents === null ? 0 : row.valueCents),
    0,
  );
  const percent = taxPercent.data;

  return {
    ok: true,
    data: {
      businessName: tenant.business_name,
      monthLabel: month.label,
      currency,
      invoicedCents,
      receivedCents,
      refundedCents,
      owedCents,
      expensesCents,
      minutes: time.data.totalMinutes,
      timeValueCents,
      taxPercent: percent,
      taxCents: percent === null ? null : monthPageTaxCents(receivedCents, percent),
      clients,
      madeOn,
    },
  };
}
