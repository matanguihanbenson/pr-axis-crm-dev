import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { categoryLabel } from "@/lib/expense-shape";
import { refundInPeriod } from "@/lib/refund-period";
import type { MoneyCalendarEvent, MoneyCalendarMonth } from "@/lib/money-calendar";
import { refundRuleReady } from "./payment-refunds";
import { query, type Result } from "./result";

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type PaymentRow = {
  id: string;
  amount_cents: number | string;
  paid_on: string;
  refunded_at?: string | null;
  invoice:
    | {
        number: string;
        currency: string | null;
        state: string;
        contact: Joined<{ name: string | null }>;
        company: Joined<{ name: string | null }>;
      }
    | Array<{
        number: string;
        currency: string | null;
        state: string;
        contact: Joined<{ name: string | null }>;
        company: Joined<{ name: string | null }>;
      }>
    | null;
};

type ExpenseRow = {
  id: string;
  spent_on: string;
  amount_cents: number | string;
  currency: string | null;
  category: string | null;
};

const SENT_OR_PAID = new Set(["sent", "paid"]);

/**
 * The month's three money movements as single days, from the same reads the
 * month page uses: payments (with the refund day), and expenses.
 */
export async function getMoneyCalendar(
  supabase: SupabaseClient,
  tenantId: string,
  month: MoneyCalendarMonth,
  businessCurrency: string | null,
): Promise<Result<MoneyCalendarEvent[]>> {
  const refundReady = await refundRuleReady(supabase);

  const [payments, expenses] = await Promise.all([
    query<PaymentRow[]>(() => {
      const base = supabase
        .from("customer_invoice_payments")
        .select(
          `id, amount_cents, paid_on${refundReady ? ", refunded_at" : ""}, invoice:customer_invoices!inner(number, currency, state, tenant_id, contact:contacts(name), company:companies(name))`,
        )
        .eq("tenant_id", tenantId)
        .eq("invoice.tenant_id", tenantId);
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
        .select("id, spent_on, amount_cents, currency, category")
        .eq("tenant_id", tenantId)
        .gte("spent_on", month.from)
        .lte("spent_on", month.to)
        .returns<ExpenseRow[]>(),
    ),
  ]);
  if (!payments.ok) return payments;
  if (!expenses.ok) return expenses;

  const events: MoneyCalendarEvent[] = [];
  const primary = (businessCurrency ?? "").trim().toUpperCase();
  for (const row of payments.data) {
    const invoice = one(row.invoice);
    if (!invoice || !SENT_OR_PAID.has(invoice.state)) continue;
    const amount = Number(row.amount_cents);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const currency = (invoice.currency ?? "").trim().toUpperCase() || primary;
    if (!currency) continue;
    const clientName =
      one(invoice.contact)?.name?.trim() || one(invoice.company)?.name?.trim() || null;
    if (refundInPeriod(row.refunded_at, month.from, month.to)) {
      const day = (row.refunded_at ?? "").slice(0, 10);
      events.push({
        id: `back-${row.id}`,
        kind: "back",
        day,
        currency,
        cents: Math.round(amount),
        clientName,
        detail: invoice.number,
      });
      continue;
    }
    if (row.paid_on < month.from || row.paid_on > month.to) continue;
    events.push({
      id: `in-${row.id}`,
      kind: "in",
      day: row.paid_on,
      currency,
      cents: Math.round(amount),
      clientName,
      detail: invoice.number,
    });
  }

  for (const row of expenses.data) {
    const amount = Number(row.amount_cents);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const currency = (row.currency ?? "").trim().toUpperCase() || primary;
    if (!currency) continue;
    events.push({
      id: `out-${row.id}`,
      kind: "out",
      day: row.spent_on,
      currency,
      cents: Math.round(amount),
      clientName: null,
      detail: categoryLabel((row.category ?? "").trim().toLowerCase()),
    });
  }

  events.sort((left, right) => left.day.localeCompare(right.day) || left.id.localeCompare(right.id));
  return { ok: true, data: events };
}
