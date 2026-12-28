import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildContactWithPerson,
  CONTACT_WITH_PERSON_INITIAL,
  contactWithPersonCopy,
  contactWithPersonFilter,
  contactWithPersonPageNumber,
  type ContactEventFilter,
  type ContactWithPersonEntry,
} from "@/lib/contact-with-person";
import {
  INVOICE_STATE,
  invoiceOverdueDaysFor,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import {
  QUOTE_STATUS,
  quoteTotalCents,
  quoteView,
  type QuoteStatus,
} from "@/lib/quotes-words";
import { moneyMapToRows, type TimelineMoney } from "@/lib/timeline";
import { workWords } from "@/lib/visit-words";
import { getContactVisits, visitStatusWords, type Visit } from "./contact-visits";
import { getContact } from "./contacts";
import { previewOf, untilWords } from "./contact-page";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { query, type Result } from "./result";
import { todayIn } from "./quotes";

export const CONTACT_TIMELINE_PAGE_SIZE = CONTACT_WITH_PERSON_INITIAL;
export const CONTACT_TIMELINE_EMPTY = contactWithPersonCopy.empty;

export const CONTACT_LINKED_EMPTY = {
  quotes: "No quotes linked yet.",
  invoices: "No invoices linked yet.",
} as const;

export type ContactTimelineEntry = ContactWithPersonEntry;

export type ContactTimelineFeatures = {
  hasMessages?: boolean;
  hasCalendar?: boolean;
  hasQuotes?: boolean;
  hasTasks?: boolean;
  hasInvoices?: boolean;
};

export type ContactTimelineActions = {
  nextVisit: {
    id: string;
    until: string;
    service: string;
    statusWords: string;
    href: string;
  } | null;
  visitsHref: string | null;
  openInvoiceCount: number;
  openOwed: TimelineMoney[];
  overdueCount: number;
  overdueOwed: TimelineMoney[];
  invoicesHref: string | null;
};

export type ContactTimelineQuote = {
  id: string;
  number: string;
  title: string;
  href: string;
  statusWords: string;
  totalCents: number;
  currency: string;
  at: string | null;
};

export type ContactTimelineInvoice = {
  id: string;
  number: string;
  href: string;
  stateWord: string;
  totalCents: number;
  owedCents: number;
  currency: string;
  overdue: boolean;
  at: string | null;
};

export type ContactTimelineData = {
  contact: { id: string; name: string };
  entries: ContactTimelineEntry[];
  total: number;
  allTotal: number;
  filter: ContactEventFilter;
  showMoney: boolean;
  hasMore: boolean;
  page: number;
  today: string;
  timeZone: string;
  actions: ContactTimelineActions;
  quotes: ContactTimelineQuote[];
  invoices: ContactTimelineInvoice[];
  showVisits: boolean;
  showQuotes: boolean;
  showInvoices: boolean;
};

export type ContactTimelineOptions = {
  page?: number;
  filter?: unknown;
  canSeeMoney?: boolean;
  timeZone?: string;
  now?: Date;
  today?: string;
  features?: ContactTimelineFeatures;
  bookingDetailsAvailable?: boolean;
  workWord?: unknown;
  currency?: string | null;
};

type QuoteRow = {
  id: string;
  number: string;
  title: string;
  status: QuoteStatus;
  valid_until: string | null;
  sent_at: string | null;
  decided_at: string | null;
  created_at: string;
  answer_source: "owner" | "customer" | null;
  quote_lines?: { quantity: number; unit_price_cents: number }[] | null;
};

type PaymentRow = {
  id: string;
  amount_cents: number;
  method: string | null;
  paid_on: string | null;
  created_at: string;
};

type InvoiceRow = {
  id: string;
  number: string;
  state: CustomerInvoiceState;
  currency: string | null;
  total_cents: number;
  due_date: string;
  sent_at: string | null;
  paid_at: string | null;
  created_at: string;
  customer_invoice_payments?: PaymentRow[] | null;
};

type TaskRow = { id: string; title: string; contact_id: string | null };

type TaskHistoryRow = {
  id: string;
  task_id: string;
  occurred_at: string;
  tasks?: TaskRow | TaskRow[] | null;
};

type MessageRow = {
  id: string;
  subject: string | null;
  sent_at: string | null;
  created_at: string;
};

const BULK_LIMIT = 500;

function firstOf<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  if (Array.isArray(value)) return value.length > 0 ? (value[0] as T) : null;
  return value as T;
}

export async function getContactTimelinePage(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  options: ContactTimelineOptions = {},
): Promise<Result<ContactTimelineData | null>> {
  const contactResult = await getContact(supabase, tenantId, contactId);
  if (!contactResult.ok) return contactResult;
  const contact = contactResult.data;
  if (!contact) return { ok: true, data: null };

  const timeZone = options.timeZone ?? "Asia/Manila";
  const now = options.now ?? new Date();
  const today = options.today ?? todayIn(timeZone, now);
  const requestedPage = contactWithPersonPageNumber(options.page);
  const filter = contactWithPersonFilter(options.filter);
  const canSeeMoney = options.canSeeMoney ?? true;
  const features = {
    hasMessages: options.features?.hasMessages ?? false,
    hasCalendar: options.features?.hasCalendar ?? false,
    hasQuotes: options.features?.hasQuotes ?? false,
    hasTasks: options.features?.hasTasks ?? false,
    hasInvoices: options.features?.hasInvoices ?? options.features?.hasQuotes ?? false,
  };
  const bookingDetailsAvailable = options.bookingDetailsAvailable ?? false;
  const currency = options.currency ?? "USD";
  const workWord = workWords(options.workWord).one;

  const [visitsResult, quotesResult, invoicesResult, taskHistoryResult, messagesResult] =
    await Promise.all([
      features.hasCalendar
        ? getContactVisits(supabase, tenantId, contactId, timeZone, null, now)
        : Promise.resolve({ ok: true as const, data: null }),
      features.hasQuotes
        ? query<QuoteRow[]>(() =>
            supabase
              .from("quotes")
              .select(
                "id, number, title, status, valid_until, sent_at, decided_at, created_at, answer_source, quote_lines(quantity, unit_price_cents)",
              )
              .eq("tenant_id", tenantId)
              .is("deleted_at", null)
              .eq("contact_id", contactId)
              .order("created_at", { ascending: false })
              .limit(BULK_LIMIT),
          )
        : Promise.resolve({ ok: true as const, data: [] as QuoteRow[] }),
      features.hasInvoices
        ? query<InvoiceRow[]>(async () => {
            const payments = await paymentsEmbed(supabase, "id, amount_cents, method, paid_on, created_at");
            return supabase
              .from("customer_invoices")
              .select(
                `id, number, state, currency, total_cents, due_date, sent_at, paid_at, created_at, ${payments}`,
              )
              .eq("tenant_id", tenantId)
              .is("deleted_at", null)
              .eq("contact_id", contactId)
              .order("created_at", { ascending: false })
              .limit(BULK_LIMIT)
              .returns<InvoiceRow[]>();
          })
        : Promise.resolve({ ok: true as const, data: [] as InvoiceRow[] }),
      features.hasTasks
        ? query<TaskHistoryRow[]>(() =>
            supabase
              .from("task_history")
              .select("id, task_id, occurred_at, tasks!inner(id, title, contact_id)")
              .eq("tenant_id", tenantId)
              .eq("kind", "completed")
              .eq("tasks.contact_id", contactId)
              .order("occurred_at", { ascending: false })
              .limit(BULK_LIMIT),
          )
        : Promise.resolve({ ok: true as const, data: [] as TaskHistoryRow[] }),
      features.hasMessages
        ? query<MessageRow[]>(() =>
            supabase
              .from("messages")
              .select("id, subject, sent_at, created_at")
              .eq("tenant_id", tenantId)
              .eq("contact_id", contactId)
              .eq("direction", "outbound")
              .eq("channel", "email")
              .eq("is_test", false)
              .order("created_at", { ascending: false })
              .limit(BULK_LIMIT),
          )
        : Promise.resolve({ ok: true as const, data: [] as MessageRow[] }),
    ]);

  if (!visitsResult.ok) return visitsResult;
  if (!quotesResult.ok) return quotesResult;
  if (!invoicesResult.ok) return invoicesResult;
  if (!taskHistoryResult.ok) return taskHistoryResult;
  if (!messagesResult.ok) return messagesResult;

  const visits = visitsResult.data;
  const quoteRows = quotesResult.data;
  const invoiceRows = invoicesResult.data;
  const taskHistory = taskHistoryResult.data;
  const messages = messagesResult.data;

  const entries: ContactWithPersonEntry[] = [];

  const noteText = contact.notes?.trim();
  if (noteText) {
    entries.push({
      key: `note-${contact.id}`,
      group: "notes",
      label: contactWithPersonCopy.labels.note,
      at: contact.updated_at || contact.created_at,
      line: contactWithPersonCopy.lines.note(previewOf(noteText, 90)),
      amountCents: null,
      currency: null,
      href: `/contacts/${contact.id}#contact-note`,
    });
  }

  const quoteList: ContactTimelineQuote[] = [];
  for (const row of quoteRows) {
    const totalCents = quoteTotalCents(
      (row.quote_lines ?? []).map((line) => ({
        description: "",
        quantity: Number(line.quantity),
        unitPriceCents: Number(line.unit_price_cents),
      })),
    );
    const view = quoteView(row.status, row.valid_until, today, row.answer_source);
    const at = row.decided_at ?? row.sent_at ?? null;
    quoteList.push({
      id: row.id,
      number: row.number,
      title: row.title,
      href: `/quotes/${row.id}`,
      statusWords: QUOTE_STATUS[view.status],
      totalCents,
      currency,
      at,
    });
    if (row.sent_at) {
      entries.push({
        key: `quote-sent-${row.id}`,
        group: "money",
        label: contactWithPersonCopy.labels.quoteSent,
        at: row.sent_at,
        line: contactWithPersonCopy.lines.quoteSent(row.number, row.title),
        amountCents: totalCents,
        currency,
        href: `/quotes/${row.id}`,
      });
    }
    if (
      (row.status === "accepted" || row.status === "declined") &&
      (row.decided_at || row.sent_at || row.created_at)
    ) {
      entries.push({
        key: `quote-answer-${row.id}`,
        group: "money",
        label:
          row.status === "accepted"
            ? contactWithPersonCopy.labels.quoteAccepted
            : contactWithPersonCopy.labels.quoteDeclined,
        at: row.decided_at || row.sent_at || row.created_at,
        line: contactWithPersonCopy.lines.quoteAnswer(row.number, row.status, row.title),
        amountCents: totalCents,
        currency,
        href: `/quotes/${row.id}`,
      });
    }
  }
  quoteList.sort(
    (left, right) => (right.at ?? "").localeCompare(left.at ?? "") || right.id.localeCompare(left.id),
  );

  const invoiceList: ContactTimelineInvoice[] = [];
  const openOwed = new Map<string, number>();
  const overdueOwed = new Map<string, number>();
  let openInvoiceCount = 0;
  let overdueCount = 0;
  for (const row of invoiceRows) {
    const invoiceCurrency = row.currency ?? currency;
    const payments = row.customer_invoice_payments ?? [];
    const paidCents = receivedOnly(payments).reduce(
      (sum, payment) => sum + Number(payment.amount_cents),
      0,
    );
    const closed = row.state === "paid" || row.state === "void";
    const owedCents = closed ? 0 : Math.max(0, Number(row.total_cents) - paidCents);
    const overdueDays = invoiceOverdueDaysFor(row.state, row.due_date, owedCents, today);
    const overdue = overdueDays !== null;
    const stateWord = overdue ? "Overdue" : INVOICE_STATE[row.state];
    const at =
      row.state === "paid"
        ? row.paid_at ?? row.created_at
        : row.state === "sent" || row.state === "draft"
          ? row.sent_at ?? row.created_at
          : row.created_at;
    invoiceList.push({
      id: row.id,
      number: row.number,
      href: `/invoices/${row.id}`,
      stateWord,
      totalCents: Number(row.total_cents),
      owedCents,
      currency: invoiceCurrency,
      overdue,
      at,
    });

    if (row.state === "draft" || row.state === "sent") {
      openInvoiceCount += 1;
      if (owedCents > 0) {
        openOwed.set(invoiceCurrency, (openOwed.get(invoiceCurrency) ?? 0) + owedCents);
      }
    }
    if (overdue) {
      overdueCount += 1;
      overdueOwed.set(invoiceCurrency, (overdueOwed.get(invoiceCurrency) ?? 0) + owedCents);
    }

    if (row.sent_at) {
      entries.push({
        key: `invoice-sent-${row.id}`,
        group: "money",
        label: contactWithPersonCopy.labels.invoiceSent,
        at: row.sent_at,
        line: contactWithPersonCopy.lines.invoiceSent(row.number),
        amountCents: Number(row.total_cents),
        currency: invoiceCurrency,
        href: `/invoices/${row.id}`,
      });
    }
    if (row.state === "paid") {
      entries.push({
        key: `invoice-paid-${row.id}`,
        group: "money",
        label: contactWithPersonCopy.labels.invoicePaid,
        at: row.paid_at ?? row.created_at,
        line: contactWithPersonCopy.lines.invoicePaid(row.number),
        amountCents: Number(row.total_cents),
        currency: invoiceCurrency,
        href: `/invoices/${row.id}`,
      });
    }
    // A refunded payment stays in the timeline on purpose: it is history, and
    // only the owed sums above leave it out.
    for (const payment of payments) {
      entries.push({
        key: `payment-${row.id}-${payment.id}`,
        group: "money",
        label: contactWithPersonCopy.labels.payment,
        at: payment.created_at || `${payment.paid_on ?? today}T12:00:00Z`,
        line: contactWithPersonCopy.lines.payment(row.number),
        amountCents: Number(payment.amount_cents),
        currency: invoiceCurrency,
        href: `/invoices/${row.id}`,
      });
    }
  }

  for (const visit of visits?.visits ?? []) {
    entries.push({
      key: `appointment-booked-${visit.id}`,
      group: "visits",
      label: contactWithPersonCopy.labels.appointment,
      at: visit.bookedAt || visit.startsAt,
      line: contactWithPersonCopy.lines.appointment(visit.title),
      amountCents: null,
      currency: null,
      href: bookingDetailsAvailable
        ? `/booking/details/${visit.id}`
        : `/contacts/${contactId}?tab=visits`,
    });
  }

  for (const row of taskHistory) {
    const task = firstOf(row.tasks);
    if (!task) continue;
    entries.push({
      key: `task-completed-${row.id}`,
      group: "notes",
      label: contactWithPersonCopy.labels.task,
      at: row.occurred_at,
      line: contactWithPersonCopy.lines.task(task.title),
      amountCents: null,
      currency: null,
      href: `/tasks/${row.task_id}`,
    });
  }

  for (const row of messages) {
    const subject = row.subject?.trim();
    entries.push({
      key: `email-sent-${row.id}`,
      group: "messages",
      label: contactWithPersonCopy.labels.email,
      at: row.sent_at || row.created_at,
      line: subject
        ? contactWithPersonCopy.lines.email(subject)
        : contactWithPersonCopy.lines.emailNoSubject,
      amountCents: null,
      currency: null,
      href: `/messages?c=${contactId}`,
    });
  }

  const list = buildContactWithPerson({
    entries,
    filter,
    canSeeMoney,
    page: requestedPage,
  });

  const upcoming = (visits?.visits ?? [])
    .filter(
      (visit: Visit) =>
        !visit.cancelled &&
        (visit.status === "booked" || visit.status === "confirmed") &&
        new Date(visit.startsAt).getTime() > now.getTime(),
    )
    .sort((left, right) => new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime());
  const nextVisitRow = upcoming[0] ?? null;
  const nextVisitHref = nextVisitRow
    ? bookingDetailsAvailable
      ? `/booking/details/${nextVisitRow.id}`
      : `/contacts/${contactId}?tab=visits`
    : null;
  const visitsHref = features.hasCalendar
    ? bookingDetailsAvailable
      ? "/booking"
      : `/contacts/${contactId}?tab=visits`
    : null;

  return {
    ok: true,
    data: {
      contact: { id: contact.id, name: contact.name },
      entries: list.entries,
      total: list.total,
      allTotal: list.allTotal,
      filter: list.filter,
      showMoney: canSeeMoney,
      hasMore: list.hasMore,
      page: list.page,
      today,
      timeZone,
      quotes: quoteList,
      invoices: invoiceList,
      showVisits: features.hasCalendar,
      showQuotes: features.hasQuotes,
      showInvoices: features.hasInvoices,
      actions: {
        nextVisit:
          nextVisitRow && nextVisitHref
            ? {
                id: nextVisitRow.id,
                until: untilWords(nextVisitRow.startsAt, now, timeZone),
                service: nextVisitRow.serviceName ?? nextVisitRow.title,
                statusWords: visitStatusWords(nextVisitRow.status),
                href: nextVisitHref,
              }
            : null,
        visitsHref,
        openInvoiceCount,
        openOwed: moneyMapToRows(openOwed),
        overdueCount,
        overdueOwed: moneyMapToRows(overdueOwed),
        invoicesHref: features.hasInvoices ? "/invoices" : null,
      },
    },
  };
}
