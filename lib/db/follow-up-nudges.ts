import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { invoiceMoneyWords, invoiceOverdueDaysFor, type CustomerInvoiceState } from "@/lib/invoice-words";
import { quoteTotalWords, quoteView, type QuoteAnswerSource, type QuoteStatus } from "@/lib/quotes-words";
import { query, type Result } from "./result";
import { FOLLOW_UPS_QUIET_DAYS } from "@/lib/follow-up-nudges";
import type { TaskListItem } from "./tasks";

const SCAN_ROWS = 200;

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export type LateInvoice = {
  id: string;
  number: string;
  client: string | null;
  contactId: string | null;
  contactEmail: string | null;
  currency: string;
  owedCents: number;
  daysLate: number;
};

export type WaitingQuote = {
  id: string;
  number: string;
  client: string | null;
  contactEmail: string | null;
  amountWords: string;
  waitWords: string;
  sentAt: string | null;
  lastChasedAt: string | null;
};

export type QuietDeal = {
  id: string;
  name: string;
  client: string | null;
  valueWords: string;
  quietDays: number;
};

export type DueTask = { id: string; task: TaskListItem };

export type FollowUpTotals = {
  invoiceCount: number;
  owedCents: number;
  quoteCount: number;
  dealCount: number;
  taskCount: number;
  otherCurrencies: string[];
};

export type FollowUps = {
  invoices: LateInvoice[];
  quotes: WaitingQuote[];
  deals: QuietDeal[];
  tasks: DueTask[];
  totals: FollowUpTotals;
};

type InvoiceRow = {
  id: string;
  number: string;
  due_date: string;
  state: CustomerInvoiceState;
  total_cents: number | string;
  currency: string;
  created_at: string;
  contact: Joined<{ id: string; name: string | null; email: string | null }>;
  company: Joined<{ name: string | null }>;
  payments: Array<{ amount_cents: number | string }> | null;
};

/**
 * The Follow-ups page, one bounded tenant-scoped read per group. Every rule is
 * the one the rest of the app already uses: a sent invoice owes its total minus
 * recorded payments, a quote waits when it is sent and unanswered, a deal is
 * quiet by its contact's newest activity, and a task is due by its due day.
 */
export async function listFollowUps(
  supabase: SupabaseClient,
  tenantId: string,
  options: { today: string; timeZone: string; currency: string | null; userId: string | null },
): Promise<Result<FollowUps>> {
  const code = options.currency ? options.currency.toUpperCase() : null;

  const [invoices, quotes, deals, tasks, snoozes] = await Promise.all([
    query<InvoiceRow[]>(() =>
      supabase
        .from("customer_invoices")
        .select(
          "id, number, due_date, state, total_cents, currency, created_at, contact:contacts(id, name, email), company:companies(name), payments:customer_invoice_payments(amount_cents)",
        )
        .eq("tenant_id", tenantId)
        .eq("state", "sent")
        .lt("due_date", options.today)
        .order("due_date", { ascending: true })
        .order("id", { ascending: true })
        .limit(SCAN_ROWS)
        .returns<InvoiceRow[]>(),
    ),
    query<
      Array<{
        id: string;
        number: string;
        status: QuoteStatus;
        valid_until: string | null;
        answer_source: QuoteAnswerSource | null;
        sent_at: string | null;
        last_chased_at: string | null;
        contact: Joined<{ name: string | null; email: string | null }>;
        lines: Array<{ quantity: number | string; unit_price_cents: number | string }> | null;
      }>
    >(() =>
      supabase
        .from("quotes")
        .select(
          "id, number, status, valid_until, answer_source, sent_at, last_chased_at, contact:contacts(name, email), lines:quote_lines(quantity, unit_price_cents)",
        )
        .eq("tenant_id", tenantId)
        .eq("status", "sent")
        .order("sent_at", { ascending: true, nullsFirst: false })
        .order("id", { ascending: true })
        .limit(SCAN_ROWS),
    ),
    query<
      Array<{
        id: string;
        name: string | null;
        value_amount: number | string | null;
        value_currency_code: string | null;
        created_at: string;
        contact: Joined<{ name: string | null; last_activity_at: string | null }>;
      }>
    >(() =>
      supabase
        .from("opportunities")
        .select(
          "id, name, value_amount, value_currency_code, created_at, contact:contacts(name, last_activity_at)",
        )
        .eq("tenant_id", tenantId)
        .is("closed_at", null)
        .is("archived_at", null)
        .is("deleted_at", null)
        .limit(SCAN_ROWS),
    ),
    query<TaskListItem[]>(() =>
      supabase
        .from("tasks")
        .select(
          "*, contact:contacts(id, name), company:companies(id, name), project:projects(id, name), opportunity:opportunities(id, title)",
        )
        .eq("tenant_id", tenantId)
        .eq("status", "open")
        .lte("due_date", options.today)
        .order("due_date", { ascending: true })
        .order("id", { ascending: true })
        .limit(SCAN_ROWS),
    ),
    options.userId
      ? query<Array<{ kind: string; item_id: string }>>(() =>
          supabase
            .from("follow_up_snoozes")
            .select("kind, item_id")
            .eq("tenant_id", tenantId)
            .eq("user_id", options.userId)
            .gte("snoozed_until", options.today)
            .limit(SCAN_ROWS),
        )
      : Promise.resolve({ ok: true as const, data: [] as Array<{ kind: string; item_id: string }> }),
  ]);
  if (snoozes && !snoozes.ok) return snoozes;
  const snoozed = new Set((snoozes?.ok ? snoozes.data : []).map((row) => `${row.kind}:${row.item_id}`));
  if (!invoices.ok) return invoices;
  if (!quotes.ok) return quotes;
  if (!deals.ok) return deals;
  if (!tasks.ok) return tasks;

  const otherCurrencies = new Set<string>();
  const lateInvoices: LateInvoice[] = [];
  let owedCents = 0;
  for (const row of invoices.data) {
    // The nudge comes first: an invoice that is paid off no longer needs a
    // nudge, so a Later record must not keep it hidden.
    const rowCode = (row.currency ?? "").toUpperCase();
    if (rowCode !== code) {
      if (rowCode) otherCurrencies.add(rowCode);
      continue;
    }
    const paid = (row.payments ?? []).reduce((sum, payment) => sum + Number(payment.amount_cents), 0);
    const owed = Math.max(Number(row.total_cents) - paid, 0);
    const daysLate = invoiceOverdueDaysFor(row.state, row.due_date, owed, options.today);
    if (daysLate === null) continue;
    if (snoozed.has(`invoice:${row.id}`)) continue;
    owedCents += owed;
    lateInvoices.push({
      id: row.id,
      number: row.number,
      client: one(row.contact)?.name ?? one(row.company)?.name ?? null,
      contactId: one(row.contact)?.id ?? null,
      contactEmail: one(row.contact)?.email?.trim() || null,
      currency: rowCode,
      owedCents: owed,
      daysLate,
    });
  }

  const waitingQuotes: WaitingQuote[] = [];
  for (const row of quotes.data) {
    // Only a sent quote still waits; an accepted, declined or ended quote is
    // gone from the read or ends the nudge, so its Later record no longer hides it.
    const view = quoteView(row.status, row.valid_until, options.today, row.answer_source);
    if (view.expired) continue;
    if (snoozed.has(`quote:${row.id}`)) continue;
    const total = (row.lines ?? []).reduce((sum, line) => {
      const quantity = Number(line.quantity);
      const unit = Number(line.unit_price_cents);
      if (!Number.isFinite(quantity) || !Number.isFinite(unit)) return sum;
      return sum + Math.round(quantity * unit);
    }, 0);
    const sentDay = row.sent_at ? row.sent_at.slice(0, 10) : options.today;
    const waitedDays = Math.max(
      0,
      Math.round(
        (Date.parse(`${options.today}T00:00:00Z`) - Date.parse(`${sentDay}T00:00:00Z`)) / 86_400_000,
      ),
    );
    waitingQuotes.push({
      id: row.id,
      number: row.number,
      client: one(row.contact)?.name ?? null,
      contactEmail: one(row.contact)?.email?.trim() || null,
      amountWords: quoteTotalWords(total, options.currency),
      waitWords:
        waitedDays <= 0
          ? "Sent today"
          : waitedDays === 1
            ? "Waiting 1 day"
            : `Waiting ${waitedDays} days`,
      sentAt: row.sent_at,
      lastChasedAt: row.last_chased_at ?? null,
    });
  }

  const quietDeals: QuietDeal[] = [];
  const nowDay = options.today;
  for (const row of deals.data) {
    const last = one(row.contact)?.last_activity_at ?? row.created_at;
    const quietDays = Math.round(
      (Date.parse(`${nowDay}T00:00:00Z`) - Date.parse(`${last.slice(0, 10)}T00:00:00Z`)) / 86_400_000,
    );
    if (quietDays < FOLLOW_UPS_QUIET_DAYS) continue;
    if (snoozed.has(`deal:${row.id}`)) continue;
    const valueCents = row.value_amount == null ? 0 : Number(row.value_amount) * 100;
    const valueCode = (row.value_currency_code ?? code ?? "").toUpperCase();
    quietDeals.push({
      id: row.id,
      name: row.name ?? "Deal",
      client: one(row.contact)?.name ?? null,
      valueWords: valueCents > 0 && valueCode === code ? invoiceMoneyWords(Math.round(valueCents), code) : "",
      quietDays,
    });
  }
  quietDeals.sort((left, right) => right.quietDays - left.quietDays || left.id.localeCompare(right.id));

  // A done task is not in the read; a task still open and due keeps its Later.
  const openTasks = tasks.data.filter(
    (row) => row.status === "open" && !snoozed.has(`task:${row.id}`),
  );
  const dueTasks: DueTask[] = openTasks.map((row) => ({ id: row.id, task: row }));

  return {
    ok: true,
    data: {
      invoices: lateInvoices.slice(0, 5),
      quotes: waitingQuotes.slice(0, 5),
      deals: quietDeals.slice(0, 5),
      tasks: dueTasks.slice(0, 5),
      totals: {
        invoiceCount: lateInvoices.length,
        owedCents,
        quoteCount: waitingQuotes.length,
        dealCount: quietDeals.length,
        taskCount: dueTasks.length,
        otherCurrencies: [...otherCurrencies].toSorted(),
      },
    },
  };
}
