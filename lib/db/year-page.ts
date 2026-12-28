import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";
import { readTaxPercent } from "./tax-set-aside";
import { refundRuleReady } from "./payment-refunds";
import { refundInPeriod } from "@/lib/refund-period";
import { categoryLabel } from "@/lib/expense-shape";
import {
  buildYearPageFacts,
  type YearPageFacts,
  type YearPageYear,
} from "@/lib/year-page";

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

type ExpenseRow = { spent_on: string; amount_cents: number | string; currency: string | null; category: string | null };
type InvoiceRow = {
  state: string;
  currency: string | null;
  total_cents: number | string;
  payments: Array<{ amount_cents: number | string }> | null;
};
type LeadRow = { source: string | null; won_at: string | null };

function one<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function whole(value: unknown): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

/**
 * The year's figures, one bounded read each: payments, expenses, invoices for
 * what is still owed, and won leads. A year with nothing still makes the page.
 */
export async function getYearPageFacts(
  supabase: SupabaseClient,
  tenant: {
    id: string;
    business_name: string;
    currency_code: string | null;
  },
  year: YearPageYear,
  madeOn: string,
): Promise<Result<YearPageFacts>> {
  const refundReady = await refundRuleReady(supabase);
  const [payments, expenses, invoices, leads, taxPercent] = await Promise.all([
    // One read carries both questions: what arrived this year, and what came
    // back this year. A refund counts in its own day, not the payment's day.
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
            `and(paid_on.gte.${year.from},paid_on.lte.${year.to}),and(refunded_at.gte.${year.from}T00:00:00.000Z,refunded_at.lte.${year.to}T23:59:59.999Z)`,
          )
        : base.gte("paid_on", year.from).lte("paid_on", year.to);
      return request.returns<PaymentRow[]>();
    }),
    query<ExpenseRow[]>(() =>
      supabase
        .from("expenses")
        .select("spent_on, amount_cents, currency, category")
        .eq("tenant_id", tenant.id)
        .gte("spent_on", year.from)
        .lte("spent_on", year.to),
    ),
    query<InvoiceRow[]>(() =>
      supabase
        .from("customer_invoices")
        .select("state, currency, total_cents, payments:customer_invoice_payments(amount_cents)")
        .eq("tenant_id", tenant.id)
        .eq("state", "sent")
        .lte("issue_date", year.to),
    ),
    query<LeadRow[]>(() =>
      supabase
        .from("contacts")
        .select("source, won_at")
        .eq("tenant_id", tenant.id)
        .eq("lifecycle", "won")
        .not("won_at", "is", null)
        .gte("won_at", `${year.from}T00:00:00.000Z`)
        .lte("won_at", `${year.to}T23:59:59.999Z`),
    ),
    readTaxPercent(supabase, tenant.id),
  ]);
  if (!payments.ok) return payments;
  if (!expenses.ok) return expenses;
  if (!invoices.ok) return invoices;
  if (!leads.ok) return leads;
  if (!taxPercent.ok) return taxPercent;

  const currency = tenant.currency_code;
  const refundedCents = payments.data.reduce((sum, row) => {
    const code = (one(row.invoice)?.currency ?? "").trim().toUpperCase();
    if (code !== (currency ?? "").toUpperCase()) return sum;
    return refundInPeriod(row.refunded_at, year.from, year.to) ? sum + whole(row.amount_cents) : sum;
  }, 0);
  const owedCents = invoices.data.reduce((sum, row) => {
    if ((row.currency ?? "").toUpperCase() !== (currency ?? "").toUpperCase()) return sum;
    const paid = (row.payments ?? []).reduce((total, payment) => total + whole(payment.amount_cents), 0);
    return sum + Math.max(whole(row.total_cents) - paid, 0);
  }, 0);

  return {
    ok: true,
    data: buildYearPageFacts({
      businessName: tenant.business_name,
      yearLabel: year.label,
      currency,
      refundedCents,
      payments: payments.data.map((row) => {
        const invoice = one(row.invoice);
        return {
          paidOn: row.paid_on,
          amountCents: row.amount_cents,
          currency: invoice?.currency ?? null,
          state: invoice?.state ?? "",
          contactId: invoice?.contact_id ?? null,
          contactName: invoice ? (one(invoice.contact)?.name ?? null) : null,
        };
      }),
      expenses: expenses.data.map((row) => ({
        spentOn: row.spent_on,
        amountCents: row.amount_cents,
        currency: row.currency,
        category: row.category,
      })),
      owedCents,
      leads: leads.data.map((row) => ({ source: row.source, wonAt: row.won_at })),
      taxPercent: taxPercent.data,
      madeOn,
      categoryLabel,
    }),
  };
}
