import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { formatMoney } from "@/lib/utils/money";
import {
  TIMELINE_MAX_PAGE,
  TIMELINE_PAGE_SIZE,
  moneyMapToRows,
  type TimelineEntry,
  type TimelineKind,
  type TimelineMoney,
  type TimelineTone,
} from "@/lib/timeline";
import { workWords } from "@/lib/visit-words";
import { getContactVisits, visitStatusWords } from "./contact-visits";
import { previewOf, untilWords } from "./contact-page";
import { getContact } from "./contacts";
import { readRepliesForContact } from "./email-replies";
import { listContactOpportunities } from "./opportunities";
import { query, type Result } from "./result";
import { todayIn } from "./quotes";
import {
  buildEmailEntries,
  buildVisitData,
  invoiceEntry,
  invoiceStateWord,
  readEmailRows,
  readHeldRows,
  readInvoices,
  readQuoteDetails,
  readQuoteIdsByContacts,
  readStageEvents,
  type StageEventRow,
} from "./timeline-shared";

export const CONTACT_TIMELINE_PAGE_SIZE = TIMELINE_PAGE_SIZE;
export const CONTACT_TIMELINE_MAX_PAGE = TIMELINE_MAX_PAGE;
export const CONTACT_TIMELINE_EMPTY = "Nothing has happened with this contact yet.";

export const CONTACT_LINKED_EMPTY = {
  quotes: "No quotes linked yet.",
  invoices: "No invoices linked yet.",
} as const;

export type ContactTimelineKind = TimelineKind;
export type ContactTimelineTone = TimelineTone;
export type ContactTimelineEntry = TimelineEntry;
export type ContactTimelineMoney = TimelineMoney;

export type ContactTimelineFeatures = {
  hasMessages?: boolean;
  hasPipeline?: boolean;
  hasCalendar?: boolean;
  hasQuotes?: boolean;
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
  openOwed: ContactTimelineMoney[];
  overdueCount: number;
  overdueOwed: ContactTimelineMoney[];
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
};

export type ContactTimelineData = {
  contact: { id: string; name: string };
  entries: ContactTimelineEntry[];
  hasMore: boolean;
  page: number;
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
  const requestedLimit = Math.trunc(options.limit ?? CONTACT_TIMELINE_PAGE_SIZE);
  const limit = Math.max(1, Math.min(Number.isFinite(requestedLimit) ? requestedLimit : CONTACT_TIMELINE_PAGE_SIZE, 1000));
  const fetchLimit = limit + 1;
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  const features = {
    hasMessages: options.features?.hasMessages ?? false,
    hasPipeline: options.features?.hasPipeline ?? false,
    hasCalendar: options.features?.hasCalendar ?? false,
    hasQuotes: options.features?.hasQuotes ?? false,
  };
  const bookingDetailsAvailable = options.bookingDetailsAvailable ?? false;
  const contactEmail = contact.email?.trim() ?? "";
  const workWord = workWords(options.workWord).one;
  const currency = options.currency ?? "USD";

  const [visits, deals, stageEvents, emailRows, heldRows, invoiceRows, quoteIds, replyRows] =
    await Promise.all([
    features.hasCalendar
      ? getContactVisits(supabase, tenantId, contactId, timeZone, null, now)
      : Promise.resolve({ ok: true as const, data: null }),
    features.hasPipeline
      ? listContactOpportunities(supabase, tenantId, contactId)
      : Promise.resolve({ ok: true as const, data: [] }),
    features.hasPipeline
      ? readStageEvents(supabase, tenantId, { contactId }, fetchLimit)
      : Promise.resolve({ ok: true as const, data: [] as StageEventRow[] }),
    features.hasMessages
      ? readEmailRows(supabase, tenantId, contactId, fetchLimit)
      : Promise.resolve({ ok: true as const, data: [] }),
    features.hasMessages && contactEmail
      ? readHeldRows(supabase, tenantId, contactEmail, fetchLimit)
      : Promise.resolve({ ok: true as const, data: [] }),
    features.hasQuotes
      ? readInvoices(supabase, tenantId, { contactId }, today)
      : Promise.resolve({ ok: true as const, data: [] }),
    features.hasQuotes
      ? readQuoteIdsByContacts(supabase, tenantId, [contactId])
      : Promise.resolve({ ok: true as const, data: [] as string[] }),
    features.hasMessages
      ? readRepliesForContact(supabase, tenantId, contactId, fetchLimit)
      : Promise.resolve({ ok: true as const, data: [] }),
  ]);

  if (!visits.ok) return visits;
  if (!deals.ok) return deals;
  if (!stageEvents.ok) return stageEvents;
  if (!emailRows.ok) return emailRows;
  if (!heldRows.ok) return heldRows;
  if (!invoiceRows.ok) return invoiceRows;
  if (!quoteIds.ok) return quoteIds;
  if (!replyRows.ok) return replyRows;
  const quoteDetails = await readQuoteDetails(supabase, tenantId, quoteIds.data, today);
  if (!quoteDetails.ok) return quoteDetails;

  const entries: ContactTimelineEntry[] = [];

  const noteText = contact.notes?.trim();
  if (noteText) {
    entries.push({
      key: `note-${contact.id}`,
      kind: "note",
      at: contact.updated_at || contact.created_at,
      title: `Note: ${previewOf(noteText, 90)}`,
      detail: null,
      state: null,
      tone: "neutral",
      href: `/contacts/${contact.id}`,
      secondaryHref: null,
      failed: false,
    });
  }

  const visitHref = (visitId: string) =>
    bookingDetailsAvailable ? `/booking/details/${visitId}` : `/contacts/${contactId}?tab=visits`;
  const visitSummary = visits.data
    ? buildVisitData(visits.data.visits, { now, hrefFor: visitHref, workWord: options.workWord })
    : { nextVisitRow: null, entries: [] };
  entries.push(...visitSummary.entries);
  const nextVisitRow = visitSummary.nextVisitRow;

  const openOwed = new Map<string, number>();
  const overdueOwed = new Map<string, number>();
  let openInvoiceCount = 0;
  let overdueCount = 0;
  for (const { detail, token } of invoiceRows.data) {
    const state = invoiceStateWord(detail);
    entries.push(invoiceEntry(detail, token));

    if (detail.state === "draft" || detail.state === "sent") {
      openInvoiceCount += 1;
      if (detail.owedCents > 0) {
        openOwed.set(detail.currency, (openOwed.get(detail.currency) ?? 0) + detail.owedCents);
      }
    }
    if (state.overdue) {
      overdueCount += 1;
      overdueOwed.set(detail.currency, (overdueOwed.get(detail.currency) ?? 0) + detail.owedCents);
    }
  }

  entries.push(
    ...buildEmailEntries({
      emailRows: emailRows.data,
      heldRows: heldRows.data,
      contactId,
      contactEmail,
    }),
  );

  for (const reply of features.hasMessages ? replyRows.data : []) {
    const who = reply.fromName?.trim() || reply.fromEmail;
    const text = reply.bodyText.trim() || reply.bodyFullText.trim();
    entries.push({
      key: `reply-${reply.id}`,
      kind: "email",
      at: reply.receivedAt,
      title: `Reply from ${who}: ${reply.subject}`,
      detail: text || null,
      state: "Reply",
      tone: "neutral",
      href: `/contacts/${contactId}#timeline`,
      secondaryHref: null,
      failed: false,
    });
  }

  const dealById = new Map(deals.data.map((deal) => [deal.id, deal]));
  const stageIds = new Set<string>();
  for (const deal of deals.data) stageIds.add(deal.stage_id);
  for (const event of stageEvents.data) {
    if (event.from_stage_id) stageIds.add(event.from_stage_id);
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

  const eventOppIds = new Set<string>();
  for (const event of stageEvents.data) {
    const deal = dealById.get(event.opportunity_id);
    if (!deal) continue;
    eventOppIds.add(deal.id);
    const toName = event.to_stage_id ? stageNames.get(event.to_stage_id) ?? "another stage" : "another stage";
    const fromName = event.from_stage_id ? stageNames.get(event.from_stage_id) ?? null : null;
    entries.push({
      key: `stage-${event.id}`,
      kind: "pipeline",
      at: event.moved_at,
      title: `Deal moved to ${toName}: ${deal.title}`,
      detail: [fromName ? `From ${fromName}` : null, deal.pipeline_name]
        .filter(Boolean)
        .join(" · ") || null,
      state: null,
      tone: "neutral",
      href: `/pipeline/${deal.id}`,
      secondaryHref: null,
      failed: false,
    });
  }
  for (const deal of deals.data) {
    const value =
      deal.value_amount == null
        ? null
        : formatMoney(Number(deal.value_amount), deal.value_currency_code ?? null);
    entries.push({
      key: `deal-${deal.id}`,
      kind: "deal",
      at: deal.created_at,
      title: `Deal opened: ${deal.title}`,
      detail: [deal.pipeline_name, deal.stage_name, value].filter(Boolean).join(" · "),
      state: null,
      tone: "neutral",
      href: `/pipeline/${deal.id}`,
      secondaryHref: null,
      failed: false,
    });
    if (
      !eventOppIds.has(deal.id) &&
      new Date(deal.updated_at).getTime() > new Date(deal.created_at).getTime()
    ) {
      entries.push({
        key: `deal-stage-${deal.id}`,
        kind: "pipeline",
        at: deal.updated_at,
        title: `Deal moved to ${deal.stage_name}: ${deal.title}`,
        detail: deal.pipeline_name || null,
        state: null,
        tone: "neutral",
        href: `/pipeline/${deal.id}`,
        secondaryHref: null,
        failed: false,
      });
    }
  }

  entries.sort(
    (left, right) => right.at.localeCompare(left.at) || right.key.localeCompare(left.key),
  );
  const hasMore = entries.length > limit;
  const visible = entries.slice(0, limit);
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

  const quoteList: ContactTimelineQuote[] = quoteDetails.data
    .map((quote) => ({
      id: quote.id,
      number: quote.number,
      title: quote.title,
      href: `/quotes/${quote.id}`,
      statusWords: quote.statusWords,
      totalCents: quote.totalCents,
      currency,
      at: quote.decidedAt ?? quote.answeredAt ?? quote.sentAt ?? null,
    }))
    .sort(
      (left, right) =>
        (right.at ?? "").localeCompare(left.at ?? "") || right.id.localeCompare(left.id),
    );
  const invoiceList: ContactTimelineInvoice[] = invoiceRows.data.map(({ detail }) => {
    const state = invoiceStateWord(detail);
    return {
      id: detail.id,
      number: detail.number,
      href: `/invoices/${detail.id}`,
      stateWord: state.stateWord,
      totalCents: detail.totalCents,
      owedCents: detail.owedCents,
      currency: detail.currency,
      overdue: state.overdue,
    };
  });

  return {
    ok: true,
    data: {
      contact: { id: contact.id, name: contact.name },
      entries: visible,
      hasMore,
      page,
      quotes: quoteList,
      invoices: invoiceList,
      showVisits: features.hasCalendar,
      showQuotes: features.hasQuotes,
      showInvoices: features.hasQuotes,
      actions: {
        nextVisit:
          nextVisitRow && nextVisitHref
            ? {
                id: nextVisitRow.id,
                until: untilWords(nextVisitRow.startsAt, now, timeZone),
                service: nextVisitRow.serviceName ?? nextVisitRow.title,
                statusWords: visitStatusWords(
                  nextVisitRow.status as Parameters<typeof visitStatusWords>[0],
                ),
                href: nextVisitHref,
              }
            : null,
        visitsHref,
        openInvoiceCount,
        openOwed: moneyMapToRows(openOwed),
        overdueCount,
        overdueOwed: moneyMapToRows(overdueOwed),
        invoicesHref: features.hasQuotes ? "/invoices" : null,
      },
    },
  };
}
