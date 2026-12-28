import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  INVOICE_STATE,
  INVOICE_STATE_TONE,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import { quoteListDateLabel } from "@/lib/quote-list";
import {
  QUOTE_STATUS_TONE,
  quoteTotalCents,
  quoteView,
  type QuoteAnswerSource,
  type QuoteStatus,
} from "@/lib/quotes-words";
import { formatDate } from "@/lib/utils/format";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { queryPage, type Result } from "./result";
import { taskDueWords } from "./tasks";

export const CONTACT_WORK_EMPTY = {
  quotes: "No quotes yet for this contact.",
  invoices: "No invoices yet for this contact.",
  visits: "No visits coming up for this contact.",
  tasks: "No open tasks for this contact.",
} as const;

export type ContactWorkQuote = {
  id: string;
  number: string;
  title: string;
  statusWords: string;
  tone: "neutral" | "ok" | "warn" | "danger";
  totalCents: number;
  dateLabel: string;
  href: string;
};

export type ContactWorkInvoice = {
  id: string;
  number: string;
  stateWords: string;
  tone: "neutral" | "ok" | "warn" | "danger";
  totalCents: number;
  owedCents: number;
  currency: string;
  href: string;
};

export type ContactWorkVisit = {
  id: string;
  day: string;
  time: string;
  serviceName: string;
  href: string;
};

export type ContactWorkTask = {
  id: string;
  title: string;
  dueWords: string;
  href: string;
};

export type ContactWorkSummary = {
  quotes: { count: number; rows: ContactWorkQuote[] };
  invoices: {
    count: number;
    totalBilledCents: number;
    totalDueCents: number;
    currency: string | null;
    rows: ContactWorkInvoice[];
  };
  visits: ContactWorkVisit[];
  tasks: { count: number; rows: ContactWorkTask[] };
};

export type ContactWorkOptions = {
  timeZone?: string;
  today?: string;
  now?: Date;
  currency?: string | null;
  bookingDetailsAvailable?: boolean;
  features?: {
    hasQuotes?: boolean;
    hasTasks?: boolean;
    hasCalendar?: boolean;
  };
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type QuoteRow = {
  id: string;
  number: string;
  title: string;
  status: QuoteStatus;
  valid_until: string | null;
  sent_at: string | null;
  answer_source: QuoteAnswerSource | null;
  created_at: string;
  lines: Array<{ quantity: number | string; unit_price_cents: number | string }> | null;
};

type InvoiceRow = {
  id: string;
  number: string;
  state: CustomerInvoiceState;
  total_cents: number | string;
  currency: string;
  created_at: string;
  payments: Array<{ amount_cents: number | string }> | null;
};

type VisitRow = {
  id: string;
  title: string;
  starts_at: string;
  status: string;
  service: Joined<{ name: string }>;
};

type TaskRow = {
  id: string;
  title: string;
  due_date: string;
};

function visitTime(startsAt: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(startsAt));
}

/**
 * One contact's work in four small reads: quotes, invoices, upcoming visits
 * and open tasks. Each read keeps the tenant filter, so another business can
 * never appear even if a raw id is passed.
 */
export async function getContactWorkSummary(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  options: ContactWorkOptions = {},
): Promise<Result<ContactWorkSummary>> {
  const timeZone = options.timeZone ?? "Asia/Manila";
  const now = options.now ?? new Date();
  const today = options.today ?? new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
  const features = {
    hasQuotes: options.features?.hasQuotes ?? true,
    hasTasks: options.features?.hasTasks ?? true,
    hasCalendar: options.features?.hasCalendar ?? true,
  };
  const bookingDetailsAvailable = options.bookingDetailsAvailable ?? false;

  const quotesPromise = features.hasQuotes
    ? queryPage<QuoteRow>(() =>
        supabase
          .from("quotes")
          .select(
            "id, number, title, status, valid_until, sent_at, answer_source, created_at, lines:quote_lines(quantity, unit_price_cents)",
            { count: "exact" },
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .eq("contact_id", contactId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .returns<QuoteRow[]>(),
      )
    : Promise.resolve({ ok: true as const, data: { rows: [] as QuoteRow[], total: 0 } });

  const invoicesPromise = features.hasQuotes
    ? queryPage<InvoiceRow>(async () => {
        const payments = await paymentsEmbed(supabase);
        // A refunded payment stays on this invoice row on purpose: the list is
        // history, and only the money sums leave it out.
        return supabase
          .from("customer_invoices")
          .select(
            `id, number, state, total_cents, currency, created_at, payments:${payments}`,
            { count: "exact" },
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .eq("contact_id", contactId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .returns<InvoiceRow[]>();
      })
    : Promise.resolve({ ok: true as const, data: { rows: [] as InvoiceRow[], total: 0 } });

  const visitsPromise = features.hasCalendar
    ? queryPage<VisitRow>(() =>
        supabase
          .from("appointments")
          .select("id, title, starts_at, status, service:services(name)", { count: "exact" })
          .eq("tenant_id", tenantId)
          .eq("contact_id", contactId)
          .eq("is_test", false)
          .is("deleted_at", null)
          .in("status", ["booked", "confirmed"])
          .gte("starts_at", now.toISOString())
          .order("starts_at", { ascending: true })
          .order("id", { ascending: true })
          .limit(3)
          .returns<VisitRow[]>(),
      )
    : Promise.resolve({ ok: true as const, data: { rows: [] as VisitRow[], total: 0 } });

  const tasksPromise = features.hasTasks
    ? queryPage<TaskRow>(() =>
        supabase
          .from("tasks")
          .select("id, title, due_date", { count: "exact" })
          .eq("tenant_id", tenantId)
          .eq("contact_id", contactId)
          .eq("status", "open")
          .order("due_date", { ascending: true })
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .limit(3)
          .returns<TaskRow[]>(),
      )
    : Promise.resolve({ ok: true as const, data: { rows: [] as TaskRow[], total: 0 } });

  const [quotesResult, invoicesResult, visitsResult, tasksResult] = await Promise.all([
    quotesPromise,
    invoicesPromise,
    visitsPromise,
    tasksPromise,
  ]);
  if (!quotesResult.ok) return quotesResult;
  if (!invoicesResult.ok) return invoicesResult;
  if (!visitsResult.ok) return visitsResult;
  if (!tasksResult.ok) return tasksResult;

  const quotes = quotesResult.data.rows.map((row) => {
    const view = quoteView(row.status, row.valid_until, today, row.answer_source);
    const totalCents = quoteTotalCents(
      (row.lines ?? []).map((line) => ({
        description: "",
        quantity: Number(line.quantity),
        unitPriceCents: Number(line.unit_price_cents),
      })),
    );
    return {
      id: row.id,
      number: row.number,
      title: row.title,
      statusWords: view.statusWords,
      tone: QUOTE_STATUS_TONE[view.status],
      totalCents,
      dateLabel: quoteListDateLabel(
        { validUntil: row.valid_until, sentAt: row.sent_at },
        timeZone,
      ),
      href: `/quotes/${row.id}`,
    } satisfies ContactWorkQuote;
  });

  let totalBilledCents = 0;
  let totalDueCents = 0;
  const invoices = invoicesResult.data.rows.map((row) => {
    const totalCents = Number(row.total_cents);
    const paidCents = receivedOnly(row.payments).reduce(
      (sum, payment) => sum + Number(payment.amount_cents),
      0,
    );
    const owedCents = row.state === "sent" ? Math.max(totalCents - paidCents, 0) : 0;
    if (row.state === "sent" || row.state === "paid") totalBilledCents += totalCents;
    totalDueCents += owedCents;
    return {
      id: row.id,
      number: row.number,
      stateWords: INVOICE_STATE[row.state],
      tone: INVOICE_STATE_TONE[row.state],
      totalCents,
      owedCents,
      currency: row.currency || options.currency || "USD",
      href: `/invoices/${row.id}`,
    } satisfies ContactWorkInvoice;
  });

  const visits = visitsResult.data.rows.map((row) => ({
    id: row.id,
    day: formatDate(row.starts_at, timeZone),
    time: visitTime(row.starts_at, timeZone),
    serviceName: one(row.service)?.name ?? row.title,
    href: bookingDetailsAvailable
      ? `/booking/details/${row.id}`
      : `/contacts/${contactId}?tab=visits`,
  }));

  const tasks = tasksResult.data.rows.map((row) => ({
    id: row.id,
    title: row.title,
    dueWords: taskDueWords(row, today),
    href: `/tasks/${row.id}`,
  }));

  return {
    ok: true,
    data: {
      quotes: { count: quotesResult.data.total || quotes.length, rows: quotes },
      invoices: {
        count: invoicesResult.data.total || invoices.length,
        totalBilledCents,
        totalDueCents,
        currency: invoices[0]?.currency ?? options.currency ?? null,
        rows: invoices.slice(0, 3),
      },
      visits,
      tasks: { count: tasksResult.data.total || tasks.length, rows: tasks },
    },
  };
}
