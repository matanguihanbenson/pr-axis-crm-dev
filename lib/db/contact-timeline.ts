import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CONTACT_STORY_ACTIONS,
  CONTACT_STORY_EMPTY,
  CONTACT_STORY_MAX_PAGE,
  CONTACT_STORY_PAGE_SIZE,
  contactStoryLines,
  contactStoryLimit,
  sortContactStory,
  storyPreview,
  type ContactStoryAction,
  type ContactStoryEntry,
} from "@/lib/contact-story";
import {
  INVOICE_STATE,
  invoiceOverdueDaysFor,
  invoiceOverdueWords,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import {
  QUOTE_STATUS,
  quoteTotalCents,
  quoteView,
  type QuoteStatus,
} from "@/lib/quotes-words";
import { moneyMapToRows, type TimelineKind, type TimelineMoney } from "@/lib/timeline";
import { workWords } from "@/lib/visit-words";
import { getContactVisits, visitStatusWords, type Visit } from "./contact-visits";
import { getContact } from "./contacts";
import { previewOf, untilWords } from "./contact-page";
import { listContactOpportunities } from "./opportunities";
import { query, type Result } from "./result";
import { todayIn } from "./quotes";

export const CONTACT_TIMELINE_PAGE_SIZE = CONTACT_STORY_PAGE_SIZE;
export const CONTACT_TIMELINE_MAX_PAGE = CONTACT_STORY_MAX_PAGE;
export const CONTACT_TIMELINE_EMPTY = CONTACT_STORY_EMPTY;

export const CONTACT_LINKED_EMPTY = {
  quotes: "No quotes linked yet.",
  invoices: "No invoices linked yet.",
} as const;

export type ContactTimelineKind = TimelineKind;
export type ContactTimelineEntry = ContactStoryEntry;

export type ContactTimelineFeatures = {
  hasMessages?: boolean;
  hasPipeline?: boolean;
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
  limit?: number;
  page?: number;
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

type DealRow = {
  id: string;
  title: string;
  value_amount: number | null;
  value_currency_code: string | null;
};

type StageEventRow = {
  id: string;
  opportunity_id: string;
  to_stage_id: string | null;
  moved_at: string;
};

type FileRow = { id: string; name: string; created_at: string };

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
  workflow: string | null;
  sent_at: string | null;
  created_at: string;
};

type ActivityRow = {
  id: string;
  action: string;
  target_type: string | null;
  target_label: string;
  target_id?: string | null;
  created_at: string;
};

const FOLLOW_UP_WORKFLOW = /follow|nurture/i;
const BULK_LIMIT = 500;

/** Which activity log actions the Timeline can fall back to, and nothing else. */
function isStoryAction(action: string): action is ContactStoryAction {
  return (CONTACT_STORY_ACTIONS as readonly string[]).includes(action);
}

function firstOf<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  if (Array.isArray(value)) return value.length > 0 ? (value[0] as T) : null;
  return value as T;
}

/** The one matching quote, or null when none matches or the label is ambiguous. */
function uniqueByLabel<T extends { id: string }>(
  matches: Map<string, T[]>,
  label: string,
): T | null {
  const found = matches.get(label) ?? [];
  const unique = [...new Map(found.map((item) => [item.id, item])).values()];
  if (unique.length !== 1) return null;
  return unique[0] ?? null;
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
  const { page, limit: storyLimit } = contactStoryLimit(options.page);
  const rowLimit = Math.max(1, Math.min(options.limit ?? storyLimit, 1000));
  const features = {
    hasMessages: options.features?.hasMessages ?? false,
    hasPipeline: options.features?.hasPipeline ?? false,
    hasCalendar: options.features?.hasCalendar ?? false,
    hasQuotes: options.features?.hasQuotes ?? false,
    hasTasks: options.features?.hasTasks ?? false,
    hasInvoices: options.features?.hasInvoices ?? options.features?.hasQuotes ?? false,
  };
  const bookingDetailsAvailable = options.bookingDetailsAvailable ?? false;
  const currency = options.currency ?? "USD";
  const workWord = workWords(options.workWord).one;

  const [
    visitsResult,
    quotesResult,
    invoicesResult,
    dealsResult,
    stageEventsResult,
    filesResult,
    taskHistoryResult,
    messagesResult,
  ] = await Promise.all([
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
            .eq("contact_id", contactId)
            .order("created_at", { ascending: false })
            .limit(BULK_LIMIT),
        )
      : Promise.resolve({ ok: true as const, data: [] as QuoteRow[] }),
    features.hasInvoices
      ? query<InvoiceRow[]>(() =>
          supabase
            .from("customer_invoices")
            .select(
              "id, number, state, currency, total_cents, due_date, sent_at, paid_at, created_at, customer_invoice_payments(id, amount_cents, method, paid_on, created_at)",
            )
            .eq("tenant_id", tenantId)
            .eq("contact_id", contactId)
            .order("created_at", { ascending: false })
            .limit(BULK_LIMIT),
        )
      : Promise.resolve({ ok: true as const, data: [] as InvoiceRow[] }),
    features.hasPipeline
      ? listContactOpportunities(supabase, tenantId, contactId)
      : Promise.resolve({ ok: true as const, data: [] }),
    features.hasPipeline
      ? query<StageEventRow[]>(() =>
          supabase
            .from("opportunity_stage_events")
            .select("id, opportunity_id, to_stage_id, moved_at")
            .eq("tenant_id", tenantId)
            .eq("contact_id", contactId)
            .order("moved_at", { ascending: false })
            .limit(BULK_LIMIT),
        )
      : Promise.resolve({ ok: true as const, data: [] as StageEventRow[] }),
    query<FileRow[]>(() =>
      supabase
        .from("record_files")
        .select("id, name, created_at")
        .eq("tenant_id", tenantId)
        .eq("contact_id", contactId)
        .order("created_at", { ascending: false })
        .limit(BULK_LIMIT),
    ),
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
            .select("id, subject, workflow, sent_at, created_at")
            .eq("tenant_id", tenantId)
            .eq("contact_id", contactId)
            .eq("direction", "outbound")
            .not("workflow", "is", null)
            .order("created_at", { ascending: false })
            .limit(BULK_LIMIT),
        )
      : Promise.resolve({ ok: true as const, data: [] as MessageRow[] }),
  ]);

  if (!visitsResult.ok) return visitsResult;
  if (!quotesResult.ok) return quotesResult;
  if (!invoicesResult.ok) return invoicesResult;
  if (!dealsResult.ok) return dealsResult;
  if (!stageEventsResult.ok) return stageEventsResult;
  if (!filesResult.ok) return filesResult;
  if (!taskHistoryResult.ok) return taskHistoryResult;
  if (!messagesResult.ok) return messagesResult;

  const visits = visitsResult.data;
  const quoteRows = quotesResult.data;
  const invoiceRows = invoicesResult.data;
  const deals = dealsResult.data;
  const stageEvents = stageEventsResult.data;
  const files = filesResult.data;
  const taskHistory = taskHistoryResult.data;
  const messages = messagesResult.data;

  const entries: ContactStoryEntry[] = [];

  // Note added: the note is one field, shown at the last edit of the person.
  const noteText = contact.notes?.trim();
  if (noteText) {
    entries.push({
      key: `note-${contact.id}`,
      kind: "note",
      at: contact.updated_at || contact.created_at,
      line: contactStoryLines.noteAdded(previewOf(noteText, 90)),
      amountCents: null,
      currency: null,
      href: `/contacts/${contact.id}#contact-note`,
    });
  }

  // Quotes: sent, accepted or declined, from the quote's own dates.
  const quoteMatches = new Map<string, Array<{ id: string; number: string; title: string; totalCents: number }>>();
  const quoteAnswerEvents = new Set<string>();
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
    const summary = { id: row.id, number: row.number, title: row.title, totalCents };
    for (const label of [row.number, row.title]) {
      if (!label) continue;
      quoteMatches.set(label, [...(quoteMatches.get(label) ?? []), summary]);
    }
    if (row.sent_at) {
      entries.push({
        key: `quote-sent-${row.id}`,
        kind: "quote",
        at: row.sent_at,
        line: contactStoryLines.quoteSent(row.number, row.title),
        amountCents: totalCents,
        currency,
        href: `/quotes/${row.id}`,
      });
    }
    if (
      (row.status === "accepted" || row.status === "declined") &&
      (row.decided_at || row.sent_at || row.created_at)
    ) {
      quoteAnswerEvents.add(`${row.id}:${row.status}`);
      entries.push({
        key: `quote-answer-${row.id}`,
        kind: "quote",
        at: row.decided_at || row.sent_at || row.created_at,
        line: contactStoryLines.quoteAnswer(row.number, row.status, row.title),
        amountCents: totalCents,
        currency,
        href: `/quotes/${row.id}`,
      });
    }
  }
  quoteList.sort(
    (left, right) => (right.at ?? "").localeCompare(left.at ?? "") || right.id.localeCompare(left.id),
  );

  // Invoices: sent, and the payments recorded on them.
  const invoiceMatches = new Map<string, InvoiceRow[]>();
  const invoiceSentIds = new Set<string>();
  const paymentCountByInvoice = new Map<string, number>();
  const invoiceList: ContactTimelineInvoice[] = [];
  const openOwed = new Map<string, number>();
  const overdueOwed = new Map<string, number>();
  let openInvoiceCount = 0;
  let overdueCount = 0;
  for (const row of invoiceRows) {
    const invoiceCurrency = row.currency ?? currency;
    const payments = row.customer_invoice_payments ?? [];
    const paidCents = payments.reduce((sum, payment) => sum + Number(payment.amount_cents), 0);
    const closed = row.state === "paid" || row.state === "void";
    const owedCents = closed ? 0 : Math.max(0, Number(row.total_cents) - paidCents);
    const overdueDays = invoiceOverdueDaysFor(row.state, row.due_date, owedCents, today);
    const overdue = overdueDays !== null;
    const stateWord = overdue
      ? "Overdue"
      : INVOICE_STATE[row.state];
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
    invoiceMatches.set(row.number, [...(invoiceMatches.get(row.number) ?? []), row]);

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
      invoiceSentIds.add(row.id);
      entries.push({
        key: `invoice-sent-${row.id}`,
        kind: "invoice",
        at: row.sent_at,
        line: contactStoryLines.invoiceSent(row.number),
        amountCents: Number(row.total_cents),
        currency: invoiceCurrency,
        href: `/invoices/${row.id}`,
      });
    }
    paymentCountByInvoice.set(row.id, payments.length);
    for (const payment of payments) {
      entries.push({
        key: `payment-${row.id}-${payment.id}`,
        kind: "payment",
        at: payment.created_at || `${payment.paid_on ?? today}T12:00:00Z`,
        line: contactStoryLines.payment(row.number),
        amountCents: Number(payment.amount_cents),
        currency: invoiceCurrency,
        href: `/invoices/${row.id}`,
      });
    }
  }

  // Files added.
  for (const file of files) {
    entries.push({
      key: `file-${file.id}`,
      kind: "file",
      at: file.created_at,
      line: contactStoryLines.fileAdded(file.name),
      amountCents: null,
      currency: null,
      href: `/files/${file.id}`,
    });
  }

  // Deals moved: from the stage events, which record each move.
  const dealById = new Map(deals.map((deal) => [deal.id, deal]));
  const stageIds = new Set<string>();
  for (const event of stageEvents) {
    if (event.to_stage_id) stageIds.add(event.to_stage_id);
  }
  const stageNames = new Map<string, string>();
  if (stageIds.size > 0) {
    const names = await query<Array<{ id: string; name: string }>>(() =>
      supabase
        .from("pipeline_stages")
        .select("id, name")
        .eq("tenant_id", tenantId)
        .in("id", [...stageIds]),
    );
    if (!names.ok) return names;
    for (const row of names.data) stageNames.set(row.id, row.name);
  }
  for (const event of stageEvents) {
    const deal = dealById.get(event.opportunity_id);
    if (!deal) continue;
    const stageName = event.to_stage_id
      ? stageNames.get(event.to_stage_id) ?? "another stage"
      : "another stage";
    entries.push({
      key: `deal-moved-${event.id}`,
      kind: "deal",
      at: event.moved_at,
      line: contactStoryLines.dealMoved(deal.title, stageName),
      amountCents: deal.value_amount == null ? null : Number(deal.value_amount),
      currency: deal.value_currency_code ?? null,
      href: `/pipeline/${deal.id}`,
    });
  }

  // Follow-ups done: completed task history rows for tasks on this person.
  for (const row of taskHistory) {
    const task = firstOf(row.tasks);
    if (!task) continue;
    entries.push({
      key: `followup-done-${row.id}`,
      kind: "followup",
      at: row.occurred_at,
      line: contactStoryLines.followUpDone(task.title),
      amountCents: null,
      currency: null,
      href: `/tasks/${row.task_id}`,
    });
  }

  // Follow-ups sent: outbound messages from a follow-up workflow.
  for (const row of messages) {
    if (!row.workflow || !FOLLOW_UP_WORKFLOW.test(row.workflow)) continue;
    const subject = row.subject?.trim() || "Follow-up";
    entries.push({
      key: `followup-sent-${row.id}`,
      kind: "followup",
      at: row.sent_at || row.created_at,
      line: contactStoryLines.followUpSent(subject),
      amountCents: null,
      currency: null,
      href: `/messages?c=${contactId}`,
    });
  }

  // Activity log fallback: the log stores no record id, so match on its stored
  // label. A label that matches no quote or invoice cannot link, and a label
  // that matches more than one cannot link either.
  const quoteLabels = new Set<string>();
  for (const row of quoteRows) {
    if (row.number) quoteLabels.add(row.number);
    if (row.title?.trim()) quoteLabels.add(row.title);
  }
  for (const row of invoiceRows) {
    if (row.number) quoteLabels.add(row.number);
  }
  const labels = [...quoteLabels].filter((label) => label.trim().length > 0);

  if (labels.length > 0) {
    const activityResult = await query<ActivityRow[]>(() =>
      supabase
        .from("activity_log")
        .select("id, action, target_type, target_label, created_at")
        .eq("tenant_id", tenantId)
        .in("action", [...CONTACT_STORY_ACTIONS])
        .in("target_label", labels)
        .order("created_at", { ascending: false })
        .limit(BULK_LIMIT),
    );
    if (!activityResult.ok) return activityResult;

    for (const row of activityResult.data) {
      if (!isStoryAction(row.action)) continue;
      const label = row.target_label;
      if (row.action === "quote.updated") {
        const quote = uniqueByLabel(quoteMatches, label);
        entries.push({
          key: `activity-${row.id}`,
          kind: "quote",
          at: row.created_at,
          line: contactStoryLines.quoteUpdated(quote?.number ?? label, quote?.title ?? ""),
          amountCents: quote?.totalCents ?? null,
          currency: quote ? currency : null,
          href: quote ? `/quotes/${quote.id}` : null,
        });
      } else if (row.action === "quote.accepted" || row.action === "quote.declined") {
        const answer = row.action === "quote.accepted" ? "accepted" : "declined";
        const quote = uniqueByLabel(quoteMatches, label);
        if (quote && quoteAnswerEvents.has(`${quote.id}:${answer}`)) continue;
        entries.push({
          key: `activity-${row.id}`,
          kind: "quote",
          at: row.created_at,
          line: contactStoryLines.quoteAnswer(quote?.number ?? label, answer, quote?.title ?? ""),
          amountCents: quote?.totalCents ?? null,
          currency: quote ? currency : null,
          href: quote ? `/quotes/${quote.id}` : null,
        });
      } else if (row.action === "invoice.created") {
        const invoice = uniqueByLabel(invoiceMatches, label);
        entries.push({
          key: `activity-${row.id}`,
          kind: "invoice",
          at: row.created_at,
          line: contactStoryLines.invoiceCreated(invoice?.number ?? label),
          amountCents: invoice ? Number(invoice.total_cents) : null,
          currency: invoice ? (invoice.currency ?? currency) : null,
          href: invoice ? `/invoices/${invoice.id}` : null,
        });
      } else if (row.action === "invoice.updated") {
        const invoice = uniqueByLabel(invoiceMatches, label);
        entries.push({
          key: `activity-${row.id}`,
          kind: "invoice",
          at: row.created_at,
          line: contactStoryLines.invoiceUpdated(invoice?.number ?? label),
          amountCents: invoice ? Number(invoice.total_cents) : null,
          currency: invoice ? (invoice.currency ?? currency) : null,
          href: invoice ? `/invoices/${invoice.id}` : null,
        });
      } else if (row.action === "invoice.repeated") {
        const invoice = uniqueByLabel(invoiceMatches, label);
        entries.push({
          key: `activity-${row.id}`,
          kind: "invoice",
          at: row.created_at,
          line: contactStoryLines.invoiceRepeated(invoice?.number ?? label),
          amountCents: invoice ? Number(invoice.total_cents) : null,
          currency: invoice ? (invoice.currency ?? currency) : null,
          href: invoice ? `/invoices/${invoice.id}` : null,
        });
      } else if (row.action === "invoice.sent") {
        const invoice = uniqueByLabel(invoiceMatches, label);
        if (invoice && invoiceSentIds.has(invoice.id)) continue;
        entries.push({
          key: `activity-${row.id}`,
          kind: "invoice",
          at: invoice?.sent_at || row.created_at,
          line: contactStoryLines.invoiceSent(invoice?.number ?? label),
          amountCents: invoice ? Number(invoice.total_cents) : null,
          currency: invoice ? (invoice.currency ?? currency) : null,
          href: invoice ? `/invoices/${invoice.id}` : null,
        });
      } else if (row.action === "invoice.reminded") {
        const invoice = uniqueByLabel(invoiceMatches, label);
        entries.push({
          key: `activity-${row.id}`,
          kind: "invoice",
          at: row.created_at,
          line: contactStoryLines.invoiceReminder(invoice?.number ?? label),
          amountCents: invoice ? Number(invoice.total_cents) : null,
          currency: invoice ? (invoice.currency ?? currency) : null,
          href: invoice ? `/invoices/${invoice.id}` : null,
        });
      } else if (row.action === "payment.recorded") {
        const invoice = uniqueByLabel(invoiceMatches, label);
        if (invoice && (paymentCountByInvoice.get(invoice.id) ?? 0) > 0) continue;
        entries.push({
          key: `activity-${row.id}`,
          kind: "payment",
          at: row.created_at,
          line: contactStoryLines.payment(invoice?.number ?? label),
          amountCents: null,
          currency: invoice ? (invoice.currency ?? currency) : null,
          href: invoice ? `/invoices/${invoice.id}` : null,
        });
      }
    }
  }

  // The lead and form rows name this contact directly through target_id. Task
  // done and quote sent already come from their own tables above, so their
  // activity rows are not read here and cannot appear twice.
  const ownRows = await query<ActivityRow[]>(() =>
    supabase
      .from("activity_log")
      .select("id, action, target_type, target_id, target_label, created_at")
      .eq("tenant_id", tenantId)
      .in("action", ["lead.created", "form.submitted"])
      .eq("target_id", contactId)
      .order("created_at", { ascending: false })
      .limit(BULK_LIMIT),
  );
  if (!ownRows.ok) return ownRows;

  for (const row of ownRows.data) {
    entries.push({
      key: `activity-${row.id}`,
      kind: "note",
      at: row.created_at,
      line:
        row.action === "form.submitted"
          ? contactStoryLines.formSubmitted(row.target_label)
          : contactStoryLines.leadAdded(row.target_label),
      amountCents: null,
      currency: null,
      href: `/contacts/${contactId}`,
    });
  }

  const sorted = sortContactStory(entries);
  const hasMore = sorted.length > rowLimit;
  const visible = sorted.slice(0, rowLimit);

  // Action strip: next visit, open invoices and overdue amount.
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
      entries: visible,
      hasMore,
      page,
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
