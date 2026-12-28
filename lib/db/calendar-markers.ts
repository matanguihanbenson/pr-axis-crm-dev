import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildCalendarMarkers,
  type CalendarMarker,
  type CalendarMarkerExpenseInput,
  type CalendarMarkerInvoiceInput,
  type CalendarMarkerOptions,
  type CalendarMarkerProjectInput,
  type CalendarMarkerQuoteInput,
} from "@/lib/calendar-markers";
import { monthRange } from "@/lib/utils/calendar-week";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { query, type Result } from "./result";

type EmptyResult<T> = { ok: true; data: T };

function none<T>(value: T): Promise<EmptyResult<T>> {
  return Promise.resolve({ ok: true, data: value });
}

/**
 * One small tenant read per marker kind for the displayed month. Invoice due
 * reads use customer_invoices_tenant_due_idx, quote expiries use
 * quotes_tenant_valid_until_idx, project dues use projects_tenant_due_idx and
 * active expense repeats use expenses_repeat_due_idx. No read runs in a day loop.
 */
export async function getCalendarMarkers(
  supabase: SupabaseClient,
  tenantId: string,
  month: string,
  today: string,
  options: CalendarMarkerOptions,
): Promise<Result<CalendarMarker[]>> {
  const range = monthRange(month);
  const from = range.firstDay;
  const to = range.lastDay;
  const showMoney = options.canSeeMoney;

  const invoicesRead =
    showMoney && options.includeInvoices
      ? query<CalendarMarkerInvoiceInput[]>(async () => {
          const payments = await paymentsEmbed(supabase);
          return supabase
            .from("customer_invoices")
            .select(
              `id, number, due_date, state, total_cents, currency, payments:${payments}`,
            )
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .eq("state", "sent")
            .gte("due_date", from)
            .lte("due_date", to)
            .order("due_date", { ascending: true })
            .order("id", { ascending: true })
            .returns<CalendarMarkerInvoiceInput[]>();
        })
      : none<CalendarMarkerInvoiceInput[]>([]);

  const quotesRead =
    showMoney && options.includeQuotes
      ? query<CalendarMarkerQuoteInput[]>(() =>
          supabase
            .from("quotes")
            .select(
              "id, number, title, status, valid_until, lines:quote_lines(quantity, unit_price_cents)",
            )
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .in("status", ["draft", "sent"])
            .gte("valid_until", from)
            .lte("valid_until", to)
            .order("valid_until", { ascending: true })
            .order("id", { ascending: true })
            .returns<CalendarMarkerQuoteInput[]>(),
        )
      : none<CalendarMarkerQuoteInput[]>([]);

  const projectsRead = options.includeProjects
    ? query<CalendarMarkerProjectInput[]>(() =>
        supabase
          .from("projects")
          .select("id, name, due_date, value_cents")
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .gte("due_date", from)
          .lte("due_date", to)
          .order("due_date", { ascending: true })
          .order("id", { ascending: true })
          .returns<CalendarMarkerProjectInput[]>(),
      )
    : none<CalendarMarkerProjectInput[]>([]);

  const expensesRead =
    showMoney && options.includeExpenses
      ? query<CalendarMarkerExpenseInput[]>(() =>
          supabase
            .from("expenses")
            .select(
              "id, paid_to, amount_cents, repeat_rule, repeat_anchor, repeat_index, repeat_stopped_at, repeat_source_id, spent_on",
            )
            .eq("tenant_id", tenantId)
            .neq("repeat_rule", "none")
            .is("repeat_stopped_at", null)
            .is("repeat_source_id", null)
            .order("id", { ascending: true })
            .returns<CalendarMarkerExpenseInput[]>(),
        )
      : none<CalendarMarkerExpenseInput[]>([]);

  const [invoices, quotes, projects, expenses] = await Promise.all([
    invoicesRead,
    quotesRead,
    projectsRead,
    expensesRead,
  ]);
  if (!invoices.ok) return invoices;
  if (!quotes.ok) return quotes;
  if (!projects.ok) return projects;
  if (!expenses.ok) return expenses;

  return {
    ok: true,
    data: buildCalendarMarkers({
      from,
      to,
      today,
      currency: options.currency,
      canSeeMoney: showMoney,
      includeInvoices: options.includeInvoices,
      includeQuotes: options.includeQuotes,
      includeProjects: options.includeProjects,
      includeExpenses: options.includeExpenses,
      invoices: invoices.data.map((row) => ({ ...row, payments: receivedOnly(row.payments) })),
      quotes: quotes.data,
      projects: projects.data,
      expenses: expenses.data,
    }),
  };
}
