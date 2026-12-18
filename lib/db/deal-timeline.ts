import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getContactVisits, visitStatusWords } from "./contact-visits";
import { previewOf, untilWords } from "./contact-page";
import { DEAL_EMPTY } from "./opportunities";
import { getQuote, todayIn } from "./quotes";
import { query, type Result } from "./result";
import {
  buildEmailEntries,
  buildVisitData,
  invoiceEntry,
  invoiceStateWord,
  paymentEntries,
  quoteEntries,
  readEmailRows,
  readHeldRows,
  readInvoices,
  readStageEvents,
  type EmailRow,
  type HeldRow,
  type InvoiceRow,
} from "./timeline-shared";
import {
  TIMELINE_MAX_PAGE,
  TIMELINE_PAGE_SIZE,
  moneyMapToRows,
  type TimelineEntry,
  type TimelineMoney,
} from "@/lib/timeline";
import { formatMoney } from "@/lib/utils/money";
import { workWords } from "@/lib/visit-words";
import type { QuoteDetail } from "@/lib/quotes-words";

export const DEAL_TIMELINE_PAGE_SIZE = TIMELINE_PAGE_SIZE;
export const DEAL_TIMELINE_MAX_PAGE = TIMELINE_MAX_PAGE;
export const DEAL_TIMELINE_EMPTY = "Nothing has happened with this deal yet.";

export type DealTimelineFeatures = {
  hasMessages?: boolean;
  hasCalendar?: boolean;
  hasQuotes?: boolean;
};

export type DealTimelineActions = {
  amount: { value: string; detail: string | null };
  stage: { value: string; detail: string };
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

export type DealStageChange = {
  id: string;
  from: string | null;
  to: string;
  at: string;
};

export type DealTimelineQuote = {
  id: string;
  number: string;
  title: string;
  href: string;
  statusWords: string;
  totalCents: number;
  currency: string;
  at: string | null;
};

export type DealTimelineInvoice = {
  id: string;
  number: string;
  href: string;
  stateWord: string;
  totalCents: number;
  owedCents: number;
  currency: string;
  overdue: boolean;
  dueDate: string;
};

export type DealTimelineData = {
  deal: { id: string; title: string };
  contact: { id: string; name: string } | null;
  company: { id: string; name: string; logoUrl: string | null } | null;
  entries: TimelineEntry[];
  hasMore: boolean;
  page: number;
  actions: DealTimelineActions;
  stageHistory: DealStageChange[];
  quotes: DealTimelineQuote[];
  invoices: DealTimelineInvoice[];
  showVisits: boolean;
  showQuotes: boolean;
  showInvoices: boolean;
};

export type DealTimelineOptions = {
  limit?: number;
  page?: number;
  timeZone?: string;
  now?: Date;
  today?: string;
  features?: DealTimelineFeatures;
  bookingDetailsAvailable?: boolean;
  workWord?: unknown;
  currency?: string | null;
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type DealRow = {
  id: string;
  title: string;
  value_amount: number | string | null;
  value_currency_code: string | null;
  stage_id: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  contact: Joined<{
    id: string;
    name: string;
    email: string | null;
    company: Joined<{ id: string; name: string; logo_url: string | null }>;
  }>;
  stage: Joined<{ id: string; name: string }>;
  pipeline: Joined<{ id: string; name: string }>;
};

const DEAL_TIMELINE_SELECT =
  "id, title, value_amount, value_currency_code, stage_id, notes, created_at, updated_at, contact:contacts(id, name, email, company:companies(id, name, logo_url)), stage:pipeline_stages(id, name), pipeline:pipelines(id, name)";

export function stageAgeWords(since: string, now: Date): string {
  const started = new Date(since).getTime();
  if (!Number.isFinite(started)) return "Just moved here";
  const ms = now.getTime() - started;
  if (ms < 60_000) return "Just moved here";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `In this stage for ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `In this stage for ${hours} hr`;
  const days = Math.floor(hours / 24);
  return `In this stage for ${days} day${days === 1 ? "" : "s"}`;
}

async function readQuoteIds(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string | null,
): Promise<Result<string[]>> {
  if (!contactId) return { ok: true, data: [] };
  const result = await query<Array<{ id: string }>>(() =>
    supabase
      .from("quotes")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("contact_id", contactId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(500),
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.map((row) => row.id) };
}

export async function getDealTimelinePage(
  supabase: SupabaseClient,
  tenantId: string,
  dealId: string,
  options: DealTimelineOptions = {},
): Promise<Result<DealTimelineData | null>> {
  const dealResult = await query<DealRow | null>(() =>
    supabase
      .from("opportunities")
      .select(DEAL_TIMELINE_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", dealId)
      .maybeSingle(),
  );
  if (!dealResult.ok) return dealResult;
  const row = dealResult.data;
  if (!row) return { ok: true, data: null };

  const contactRow = one(row.contact);
  const companyRow = contactRow ? one(contactRow.company) : null;
  const contact = contactRow
    ? { id: contactRow.id, name: contactRow.name, email: contactRow.email }
    : null;
  const company = companyRow
    ? { id: companyRow.id, name: companyRow.name, logoUrl: companyRow.logo_url ?? null }
    : null;
  const stage = one(row.stage);
  const pipeline = one(row.pipeline);

  const timeZone = options.timeZone ?? "Asia/Manila";
  const now = options.now ?? new Date();
  const today = options.today ?? todayIn(timeZone, now);
  const requestedLimit = Math.trunc(options.limit ?? DEAL_TIMELINE_PAGE_SIZE);
  const limit = Math.max(
    1,
    Math.min(Number.isFinite(requestedLimit) ? requestedLimit : DEAL_TIMELINE_PAGE_SIZE, 1000),
  );
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  const features = {
    hasMessages: options.features?.hasMessages ?? false,
    hasCalendar: options.features?.hasCalendar ?? false,
    hasQuotes: options.features?.hasQuotes ?? false,
  };
  const bookingDetailsAvailable = options.bookingDetailsAvailable ?? false;
  const email = contact?.email?.trim() ?? "";
  const currency = options.currency ?? row.value_currency_code ?? "USD";

  const [stageEvents, visits, invoiceRows, contactQuoteIds, emailRows, heldRows] =
    await Promise.all([
      readStageEvents(supabase, tenantId, { opportunityId: row.id }, 1000),
      features.hasCalendar && contact
        ? getContactVisits(supabase, tenantId, contact.id, timeZone, null, now)
        : Promise.resolve({ ok: true as const, data: null }),
      features.hasQuotes
        ? readInvoices(supabase, tenantId, { contactId: contact?.id, companyId: company?.id }, today)
        : Promise.resolve({ ok: true as const, data: [] as InvoiceRow[] }),
      features.hasQuotes
        ? readQuoteIds(supabase, tenantId, contact?.id ?? null)
        : Promise.resolve({ ok: true as const, data: [] as string[] }),
      features.hasMessages && contact
        ? readEmailRows(supabase, tenantId, contact.id, 500)
        : Promise.resolve({ ok: true as const, data: [] as EmailRow[] }),
      features.hasMessages && contact && email
        ? readHeldRows(supabase, tenantId, email, 500)
        : Promise.resolve({ ok: true as const, data: [] as HeldRow[] }),
    ]);
  if (!stageEvents.ok) return stageEvents;
  if (!visits.ok) return visits;
  if (!invoiceRows.ok) return invoiceRows;
  if (!contactQuoteIds.ok) return contactQuoteIds;
  if (!emailRows.ok) return emailRows;
  if (!heldRows.ok) return heldRows;

  const stageIds = new Set<string>();
  if (stage?.id) stageIds.add(stage.id);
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
    for (const stageName of names.data) stageNames.set(stageName.id, stageName.name);
  }

  const quoteIds = new Set<string>(contactQuoteIds.data);
  for (const invoice of invoiceRows.data) {
    if (invoice.detail.quoteId) quoteIds.add(invoice.detail.quoteId);
  }
  const quoteRows = await Promise.all(
    [...quoteIds].map((quoteId) => getQuote(supabase, tenantId, quoteId, today)),
  );
  const quotes: QuoteDetail[] = [];
  for (const result of quoteRows) {
    if (!result.ok) return result;
    if (result.data) quotes.push(result.data);
  }

  const entries: TimelineEntry[] = [];

  const noteText = row.notes?.trim();
  if (noteText) {
    entries.push({
      key: `note-${row.id}`,
      kind: "note",
      at: row.updated_at,
      title: `Note: ${previewOf(noteText, 90)}`,
      detail: null,
      state: null,
      tone: "neutral",
      href: `/pipeline/${row.id}`,
      secondaryHref: null,
      failed: false,
    });
  }

  const currentStageName = stage?.name ?? stageNames.get(row.stage_id) ?? "Not recorded";
  for (const event of stageEvents.data) {
    const toName = event.to_stage_id
      ? stageNames.get(event.to_stage_id) ?? "another stage"
      : "another stage";
    const fromName = event.from_stage_id ? stageNames.get(event.from_stage_id) ?? null : null;
    entries.push({
      key: `stage-${event.id}`,
      kind: "pipeline",
      at: event.moved_at,
      title: `Deal moved to ${toName}: ${row.title}`,
      detail: [fromName ? `From ${fromName}` : null, pipeline?.name]
        .filter(Boolean)
        .join(" · ") || null,
      state: null,
      tone: "neutral",
      href: `/pipeline/${row.id}`,
      secondaryHref: null,
      failed: false,
    });
  }

  const visitHref = (visitId: string) =>
    bookingDetailsAvailable
      ? `/booking/details/${visitId}`
      : contact
        ? `/contacts/${contact.id}?tab=visits`
        : "/booking";
  const visitSummary = visits.data
    ? buildVisitData(visits.data.visits, { now, hrefFor: visitHref, workWord: options.workWord })
    : { nextVisitRow: null, entries: [] };
  entries.push(...visitSummary.entries);
  const nextVisitRow = visitSummary.nextVisitRow;

  for (const quote of quotes) {
    entries.push(...quoteEntries(quote, currency));
  }

  const openOwed = new Map<string, number>();
  const overdueOwed = new Map<string, number>();
  let openInvoiceCount = 0;
  let overdueCount = 0;
  for (const { detail, token } of invoiceRows.data) {
    const state = invoiceStateWord(detail);
    entries.push(invoiceEntry(detail, token), ...paymentEntries(detail));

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

  if (contact && features.hasMessages) {
    const tokens = new Set<string>();
    const addToken = (value: string | null | undefined) => {
      const token = value?.trim().toLowerCase();
      if (token && token.length >= 3) tokens.add(token);
    };
    addToken(row.title);
    for (const quote of quotes) {
      addToken(quote.number);
      addToken(quote.title);
    }
    for (const invoice of invoiceRows.data) addToken(invoice.detail.number);
    const matches = (text: string) => {
      if (tokens.size === 0) return false;
      const lower = text.toLowerCase();
      for (const token of tokens) {
        if (lower.includes(token)) return true;
      }
      return false;
    };
    entries.push(
      ...buildEmailEntries({
        emailRows: emailRows.data,
        heldRows: heldRows.data,
        contactId: contact.id,
        contactEmail: email,
        matches,
      }),
    );
  }

  entries.sort(
    (left, right) => right.at.localeCompare(left.at) || right.key.localeCompare(left.key),
  );
  const hasMore = entries.length > limit;
  const visible = entries.slice(0, limit);
  const nextVisitHref = nextVisitRow
    ? bookingDetailsAvailable
      ? `/booking/details/${nextVisitRow.id}`
      : contact
        ? `/contacts/${contact.id}?tab=visits`
        : null
    : null;
  const visitsHref = features.hasCalendar
    ? bookingDetailsAvailable
      ? "/booking"
      : contact
        ? `/contacts/${contact.id}?tab=visits`
        : "/booking"
    : null;
  const stageHistory: DealStageChange[] = stageEvents.data.map((event) => ({
    id: event.id,
    from: event.from_stage_id ? stageNames.get(event.from_stage_id) ?? null : null,
    to: event.to_stage_id ? stageNames.get(event.to_stage_id) ?? "another stage" : "another stage",
    at: event.moved_at,
  }));
  const quoteList: DealTimelineQuote[] = quotes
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
  const invoiceList: DealTimelineInvoice[] = invoiceRows.data
    .map(({ detail }) => {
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
        dueDate: detail.dueDate,
      };
    });
  const stageSince =
    stageEvents.data[0]?.moved_at ??
    (new Date(row.updated_at).getTime() > new Date(row.created_at).getTime()
      ? row.updated_at
      : row.created_at);
  const amountValue =
    row.value_amount == null
      ? "No value"
      : formatMoney(Number(row.value_amount), row.value_currency_code ?? null);

  return {
    ok: true,
    data: {
      deal: { id: row.id, title: row.title },
      contact: contact ? { id: contact.id, name: contact.name } : null,
      company,
      entries: visible,
      hasMore,
      page,
      stageHistory,
      quotes: quoteList,
      invoices: invoiceList,
      showVisits: features.hasCalendar,
      showQuotes: features.hasQuotes,
      showInvoices: features.hasQuotes,
      actions: {
        amount: {
          value: amountValue,
          detail: row.value_amount == null ? DEAL_EMPTY.value : null,
        },
        stage: {
          value: currentStageName,
          detail: stageAgeWords(stageSince, now),
        },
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
