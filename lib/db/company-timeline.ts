import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  TIMELINE_MAX_PAGE,
  TIMELINE_PAGE_SIZE,
  moneyMapToRows,
  type TimelineEntry,
  type TimelineMoney,
} from "@/lib/timeline";
import { workWords } from "@/lib/visit-words";
import { getContactVisits, type Visit } from "./contact-visits";
import { jobTitleOf, personMarks } from "./company-content";
import { previewOf, quietDays } from "./contact-page";
import { getQuote, todayIn } from "./quotes";
import { query, type Result } from "./result";
import {
  buildEmailEntries,
  buildVisitData,
  invoiceEntry,
  invoiceStateWord,
  paymentEntries,
  quoteEntries,
  readEmailRowsForContacts,
  readHeldRows,
  readInvoices,
  readStageEvents,
  type HeldRow,
  type InvoiceRow,
  type StageEventRow,
} from "./timeline-shared";
import type { QuoteDetail } from "@/lib/quotes-words";

export const COMPANY_TIMELINE_PAGE_SIZE = TIMELINE_PAGE_SIZE;
export const COMPANY_TIMELINE_MAX_PAGE = TIMELINE_MAX_PAGE;
export const COMPANY_TIMELINE_EMPTY = "Nothing has happened with this company yet.";

export const COMPANY_LINKED_EMPTY = {
  mainContact: "No contact linked yet.",
  contacts: "No contacts linked yet.",
  deals: "No deals linked yet.",
  quotes: "No quotes linked yet.",
  invoices: "No invoices linked yet.",
} as const;

export type CompanyTimelineFeatures = {
  hasMessages?: boolean;
  hasPipeline?: boolean;
  hasCalendar?: boolean;
  hasQuotes?: boolean;
};

export type CompanyTimelineContact = {
  id: string;
  name: string;
  href: string;
  jobTitle: string | null;
  reach: { kind: "phone" | "email"; value: string } | null;
  nextVisitAt: string | null;
  marks: [string, string];
};

export type CompanyTimelineDeal = {
  id: string;
  title: string;
  href: string;
  stage: string;
  amount: number | null;
  currency: string | null;
  expectedClose: string | null;
  quietDays: number;
  open: boolean;
};

export type CompanyTimelineQuote = {
  id: string;
  number: string;
  title: string;
  href: string;
  statusWords: string;
  totalCents: number;
  currency: string;
  at: string | null;
};

export type CompanyTimelineInvoice = {
  id: string;
  number: string;
  href: string;
  stateWord: string;
  owedCents: number;
  totalCents: number;
  currency: string;
  overdue: boolean;
  dueDate: string;
  paidAt: string | null;
};

export type CompanyTimelineActions = {
  mainContact: { id: string; name: string; href: string } | null;
  contactsHref: string;
  dealsHref: string | null;
  openDealCount: number;
  openDealTotals: TimelineMoney[];
  wonDealCount: number;
  wonDealTotals: TimelineMoney[];
  openInvoiceCount: number;
  openOwed: TimelineMoney[];
  overdueCount: number;
  overdueOwed: TimelineMoney[];
  invoicesHref: string | null;
};

export type CompanyTimelineData = {
  company: {
    id: string;
    name: string;
    logoUrl: string | null;
    phone: string | null;
    email: string | null;
    website: string | null;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
  };
  contacts: CompanyTimelineContact[];
  deals: CompanyTimelineDeal[];
  quotes: CompanyTimelineQuote[];
  invoices: CompanyTimelineInvoice[];
  entries: TimelineEntry[];
  hasMore: boolean;
  page: number;
  actions: CompanyTimelineActions;
  showDeals: boolean;
  showQuotes: boolean;
  showInvoices: boolean;
};

export type CompanyTimelineOptions = {
  limit?: number;
  page?: number;
  timeZone?: string;
  now?: Date;
  today?: string;
  features?: CompanyTimelineFeatures;
  bookingDetailsAvailable?: boolean;
  workWord?: unknown;
  currency?: string | null;
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type CompanyRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  notes: string | null;
  logo_url: string | null;
  created_at: string;
  updated_at: string;
};

type ContactRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  lifecycle: string;
  replied: boolean;
  booked: boolean;
  no_show: boolean;
  custom_fields: unknown;
  tags: string[] | null;
  notes: string | null;
  last_activity_at: string | null;
  created_at: string;
  updated_at: string;
};

type DealRow = {
  id: string;
  title: string;
  pipeline_id: string;
  stage_id: string;
  value_amount: number | string | null;
  value_currency_code: string | null;
  expected_close_date: string | null;
  closed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  stage: Joined<{ name: string }>;
  pipeline: Joined<{ name: string }>;
};

type WonDealRow = {
  value_amount: number | string | null;
  value_currency_code: string | null;
};

function contactHref(person: Pick<ContactRow, "id" | "lifecycle">): string {
  return person.lifecycle === "won" ? `/contacts/${person.id}` : `/leads/${person.id}`;
}

/** The main contact is the person with the newest activity, then by name. */
export function pickMainContact<T extends { name: string; lastActivityAt: string | null }>(
  contacts: T[],
): T | null {
  if (contacts.length === 0) return null;
  return (
    [...contacts].sort(
      (left, right) =>
        (right.lastActivityAt ?? "").localeCompare(left.lastActivityAt ?? "") ||
        left.name.localeCompare(right.name),
    )[0] ?? null
  );
}

async function readCompanyVisits(
  supabase: SupabaseClient,
  tenantId: string,
  contactIds: string[],
  timeZone: string,
  currency: string | null,
  now: Date,
): Promise<Result<{ visits: Visit[]; contactIdByVisit: Map<string, string>; nextVisitByContact: Map<string, string> }>> {
  const contactIdByVisit = new Map<string, string>();
  const nextVisitByContact = new Map<string, string>();
  const visits: Visit[] = [];
  if (contactIds.length === 0) return { ok: true, data: { visits, contactIdByVisit, nextVisitByContact } };

  const results = await Promise.all(
    contactIds.map(async (contactId) => ({
      contactId,
      result: await getContactVisits(supabase, tenantId, contactId, timeZone, currency, now),
    })),
  );
  for (const { contactId, result } of results) {
    if (!result.ok) return result;
    for (const visit of result.data.visits) {
      visits.push(visit);
      contactIdByVisit.set(visit.id, contactId);
    }
    const upcoming = result.data.visits
      .filter(
        (visit) =>
          !visit.cancelled &&
          (visit.status === "booked" || visit.status === "confirmed") &&
          new Date(visit.startsAt).getTime() > now.getTime(),
      )
      .sort((left, right) => new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime());
    if (upcoming[0]) nextVisitByContact.set(contactId, upcoming[0].startsAt);
  }
  return { ok: true, data: { visits, contactIdByVisit, nextVisitByContact } };
}

async function readHeldRowsForEmails(
  supabase: SupabaseClient,
  tenantId: string,
  emails: string[],
  limit: number,
): Promise<Result<HeldRow[]>> {
  if (emails.length === 0) return { ok: true, data: [] };
  const results = await Promise.all(
    emails.map((email) => readHeldRows(supabase, tenantId, email, limit)),
  );
  const byId = new Map<string, HeldRow>();
  for (const result of results) {
    if (!result.ok) return result;
    for (const row of result.data) {
      if (!byId.has(row.id)) byId.set(row.id, row);
    }
  }
  return {
    ok: true,
    data: [...byId.values()]
      .sort(
        (left, right) =>
          right.received_at.localeCompare(left.received_at) || right.id.localeCompare(left.id),
      )
      .slice(0, limit),
  };
}

export async function getCompanyTimelinePage(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
  options: CompanyTimelineOptions = {},
): Promise<Result<CompanyTimelineData | null>> {
  const [companyResult, contactsResult] = await Promise.all([
    query<CompanyRow | null>(() =>
      supabase
        .from("companies")
        .select("id, name, phone, email, website, notes, logo_url, created_at, updated_at")
        .eq("tenant_id", tenantId)
        .eq("id", companyId)
        .maybeSingle<CompanyRow>(),
    ),
    query<ContactRow[]>(() =>
      supabase
        .from("contacts")
        .select(
          "id, name, phone, email, lifecycle, replied, booked, no_show, custom_fields, tags, notes, last_activity_at, created_at, updated_at",
        )
        .eq("tenant_id", tenantId)
        .eq("company_id", companyId)
        .is("deleted_at", null)
        .order("name", { ascending: true }),
    ),
  ]);
  if (!companyResult.ok) return companyResult;
  if (!contactsResult.ok) return contactsResult;
  const row = companyResult.data;
  if (!row) return { ok: true, data: null };

  const timeZone = options.timeZone ?? "Asia/Manila";
  const now = options.now ?? new Date();
  const today = options.today ?? todayIn(timeZone, now);
  const requestedLimit = Math.trunc(options.limit ?? COMPANY_TIMELINE_PAGE_SIZE);
  const limit = Math.max(
    1,
    Math.min(Number.isFinite(requestedLimit) ? requestedLimit : COMPANY_TIMELINE_PAGE_SIZE, 1000),
  );
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  const features = {
    hasMessages: options.features?.hasMessages ?? false,
    hasPipeline: options.features?.hasPipeline ?? false,
    hasCalendar: options.features?.hasCalendar ?? false,
    hasQuotes: options.features?.hasQuotes ?? false,
  };
  const bookingDetailsAvailable = options.bookingDetailsAvailable ?? false;
  const currency = options.currency ?? "USD";
  const people = contactsResult.data;
  const contactIds = people.map((person) => person.id);
  const emails = [
    ...new Set(
      [row.email ?? "", ...people.map((person) => person.email ?? "")]
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];

  const [dealsResult, wonDealsResult, visitsResult, invoiceRows, contactQuoteIds, emailRows, heldRows] =
    await Promise.all([
      features.hasPipeline
        ? query<DealRow[]>(() =>
            supabase
              .from("opportunities")
              .select(
                "id, title, pipeline_id, stage_id, value_amount, value_currency_code, expected_close_date, closed_at, notes, created_at, updated_at, contact:contacts!inner(company_id), stage:pipeline_stages(name), pipeline:pipelines(name)",
              )
              .eq("tenant_id", tenantId)
              .eq("contacts.company_id", companyId)
              .is("archived_at", null)
              .is("deleted_at", null)
              .order("updated_at", { ascending: false }),
          )
        : Promise.resolve({ ok: true as const, data: [] as DealRow[] }),
      features.hasPipeline && contactIds.length > 0
        ? query<WonDealRow[]>(() =>
            supabase
              .from("opportunity_archive")
              .select("value_amount, value_currency_code")
              .eq("tenant_id", tenantId)
              .in("contact_id", contactIds)
              .eq("contact_lifecycle", "won"),
          )
        : Promise.resolve({ ok: true as const, data: [] as WonDealRow[] }),
      features.hasCalendar && contactIds.length > 0
        ? readCompanyVisits(supabase, tenantId, contactIds, timeZone, currency, now)
        : Promise.resolve({
            ok: true as const,
            data: {
              visits: [] as Visit[],
              contactIdByVisit: new Map<string, string>(),
              nextVisitByContact: new Map<string, string>(),
            },
          }),
      features.hasQuotes
        ? readInvoices(supabase, tenantId, { companyId, contactIds }, today)
        : Promise.resolve({ ok: true as const, data: [] as InvoiceRow[] }),
      features.hasQuotes && contactIds.length > 0
        ? query<Array<{ id: string }>>(() =>
            supabase
              .from("quotes")
              .select("id")
              .eq("tenant_id", tenantId)
              .in("contact_id", contactIds)
              .order("updated_at", { ascending: false })
              .order("id", { ascending: false })
              .limit(500),
          )
        : Promise.resolve({ ok: true as const, data: [] as Array<{ id: string }> }),
      features.hasMessages && contactIds.length > 0
        ? readEmailRowsForContacts(supabase, tenantId, contactIds, 500)
        : Promise.resolve({ ok: true as const, data: [] }),
      features.hasMessages && emails.length > 0
        ? readHeldRowsForEmails(supabase, tenantId, emails, 500)
        : Promise.resolve({ ok: true as const, data: [] as HeldRow[] }),
    ]);
  if (!dealsResult.ok) return dealsResult;
  if (!wonDealsResult.ok) return wonDealsResult;
  if (!visitsResult.ok) return visitsResult;
  if (!invoiceRows.ok) return invoiceRows;
  if (!contactQuoteIds.ok) return contactQuoteIds;
  if (!emailRows.ok) return emailRows;
  if (!heldRows.ok) return heldRows;

  const dealRows = dealsResult.data;
  const dealIds = dealRows.map((deal) => deal.id);
  const [stageEventsResult, quoteDetails] = await Promise.all([
    features.hasPipeline && dealIds.length > 0
      ? readStageEvents(supabase, tenantId, { opportunityIds: dealIds }, 1000)
      : Promise.resolve({ ok: true as const, data: [] as StageEventRow[] }),
    (async (): Promise<Result<QuoteDetail[]>> => {
      const quoteIds = new Set<string>(contactQuoteIds.data.map((quote) => quote.id));
      for (const invoice of invoiceRows.data) {
        if (invoice.detail.quoteId) quoteIds.add(invoice.detail.quoteId);
      }
      const results = await Promise.all(
        [...quoteIds].map((quoteId) => getQuote(supabase, tenantId, quoteId, today)),
      );
      const quotes: QuoteDetail[] = [];
      for (const result of results) {
        if (!result.ok) return result;
        if (result.data) quotes.push(result.data);
      }
      return { ok: true, data: quotes };
    })(),
  ]);
  if (!stageEventsResult.ok) return stageEventsResult;
  if (!quoteDetails.ok) return quoteDetails;
  const stageEvents = stageEventsResult.data;
  const quotes = quoteDetails.data;

  const stageIds = new Set<string>();
  for (const deal of dealRows) stageIds.add(deal.stage_id);
  for (const event of stageEvents) {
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
    for (const stage of names.data) stageNames.set(stage.id, stage.name);
  }

  const entries: TimelineEntry[] = [];

  const companyNote = row.notes?.trim();
  if (companyNote) {
    entries.push({
      key: `note-company-${row.id}`,
      kind: "note",
      at: row.updated_at || row.created_at,
      title: `Note: ${previewOf(companyNote, 90)}`,
      detail: null,
      state: null,
      tone: "neutral",
      href: `/companies/${row.id}`,
      secondaryHref: null,
      failed: false,
    });
  }
  for (const person of people) {
    const note = person.notes?.trim();
    if (!note) continue;
    entries.push({
      key: `note-contact-${person.id}`,
      kind: "note",
      at: person.updated_at || person.created_at,
      title: `Note: ${previewOf(note, 90)}`,
      detail: person.name,
      state: null,
      tone: "neutral",
      href: contactHref(person),
      secondaryHref: null,
      failed: false,
    });
  }
  for (const deal of dealRows) {
    const note = deal.notes?.trim();
    if (!note) continue;
    entries.push({
      key: `note-deal-${deal.id}`,
      kind: "note",
      at: deal.updated_at,
      title: `Note: ${previewOf(note, 90)}`,
      detail: deal.title,
      state: null,
      tone: "neutral",
      href: `/pipeline/${deal.id}`,
      secondaryHref: null,
      failed: false,
    });
  }

  const visitHref = (visitId: string) => {
    if (bookingDetailsAvailable) return `/booking/details/${visitId}`;
    const contactId = visitsResult.data.contactIdByVisit.get(visitId);
    return contactId ? `/contacts/${contactId}?tab=visits` : "/booking";
  };
  const visitSummary = buildVisitData(visitsResult.data.visits, {
    now,
    hrefFor: visitHref,
    workWord: options.workWord,
  });
  entries.push(...visitSummary.entries);

  for (const quote of quotes) {
    entries.push(...quoteEntries(quote, currency));
  }

  const openOwed = new Map<string, number>();
  const overdueOwed = new Map<string, number>();
  let openInvoiceCount = 0;
  let overdueCount = 0;
  const invoices: CompanyTimelineInvoice[] = [];
  for (const { detail, token } of invoiceRows.data) {
    const state = invoiceStateWord(detail);
    entries.push(invoiceEntry(detail, token), ...paymentEntries(detail));
    invoices.push({
      id: detail.id,
      number: detail.number,
      href: `/invoices/${detail.id}`,
      stateWord: state.stateWord,
      owedCents: detail.owedCents,
      totalCents: detail.totalCents,
      currency: detail.currency,
      overdue: state.overdue,
      dueDate: detail.dueDate,
      paidAt: detail.paidAt,
    });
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

  if (features.hasMessages) {
    entries.push(
      ...buildEmailEntries({
        emailRows: emailRows.data,
        heldRows: heldRows.data,
        contactEmails: emails,
        hrefFor: (emailRow) =>
          emailRow.contact_id ? `/messages?c=${emailRow.contact_id}` : "/messages",
      }),
    );
  }

  const dealById = new Map(dealRows.map((deal) => [deal.id, deal]));
  const eventOppIds = new Set<string>();
  for (const event of stageEvents) {
    const deal = dealById.get(event.opportunity_id);
    if (!deal) continue;
    eventOppIds.add(deal.id);
    const toName = event.to_stage_id
      ? stageNames.get(event.to_stage_id) ?? "another stage"
      : "another stage";
    const fromName = event.from_stage_id ? stageNames.get(event.from_stage_id) ?? null : null;
    const pipeline = one(deal.pipeline);
    entries.push({
      key: `stage-${event.id}`,
      kind: "pipeline",
      at: event.moved_at,
      title: `Deal moved to ${toName}: ${deal.title}`,
      detail: [fromName ? `From ${fromName}` : null, pipeline?.name]
        .filter(Boolean)
        .join(" · ") || null,
      state: null,
      tone: "neutral",
      href: `/pipeline/${deal.id}`,
      secondaryHref: null,
      failed: false,
    });
  }
  for (const deal of dealRows) {
    if (
      eventOppIds.has(deal.id) ||
      new Date(deal.updated_at).getTime() <= new Date(deal.created_at).getTime()
    ) {
      continue;
    }
    const stageName =
      one(deal.stage)?.name ?? stageNames.get(deal.stage_id) ?? "another stage";
    const pipeline = one(deal.pipeline);
    entries.push({
      key: `deal-stage-${deal.id}`,
      kind: "pipeline",
      at: deal.updated_at,
      title: `Deal moved to ${stageName}: ${deal.title}`,
      detail: pipeline?.name || null,
      state: null,
      tone: "neutral",
      href: `/pipeline/${deal.id}`,
      secondaryHref: null,
      failed: false,
    });
  }

  entries.sort(
    (left, right) => right.at.localeCompare(left.at) || right.key.localeCompare(left.key),
  );
  const hasMore = entries.length > limit;
  const visible = entries.slice(0, limit);

  const nextVisitByContact = visitsResult.data.nextVisitByContact;
  const contacts: CompanyTimelineContact[] = people.map((person) => ({
    id: person.id,
    name: person.name,
    href: contactHref(person),
    jobTitle: jobTitleOf(person.custom_fields),
    reach: person.phone?.trim()
      ? { kind: "phone" as const, value: person.phone.trim() }
      : person.email?.trim()
        ? { kind: "email" as const, value: person.email.trim() }
        : null,
    nextVisitAt: nextVisitByContact.get(person.id) ?? null,
    marks: personMarks(person.lifecycle, person),
  }));

  const main = pickMainContact(
    people.map((person) => ({
      id: person.id,
      name: person.name,
      href: contactHref(person),
      lastActivityAt: person.last_activity_at,
    })),
  );

  const deals: CompanyTimelineDeal[] = dealRows.map((deal) => ({
    id: deal.id,
    title: deal.title,
    href: `/pipeline/${deal.id}`,
    stage: one(deal.stage)?.name ?? stageNames.get(deal.stage_id) ?? "No stage",
    amount: deal.value_amount == null ? null : Number(deal.value_amount),
    currency: deal.value_currency_code,
    expectedClose: deal.expected_close_date,
    quietDays: quietDays(deal.updated_at, now),
    open: deal.closed_at === null,
  }));

  const openDeals = deals.filter((deal) => deal.open);
  const openDealMap = new Map<string, number>();
  for (const deal of openDeals) {
    if (deal.amount == null) continue;
    const code = (deal.currency ?? "USD").toUpperCase() || "USD";
    openDealMap.set(code, (openDealMap.get(code) ?? 0) + Math.round(deal.amount * 100));
  }
  const wonDealMap = new Map<string, number>();
  for (const deal of wonDealsResult.data) {
    if (deal.value_amount == null) continue;
    const amount = Number(deal.value_amount);
    if (!Number.isFinite(amount)) continue;
    const code = (deal.value_currency_code ?? "USD").toUpperCase() || "USD";
    wonDealMap.set(code, (wonDealMap.get(code) ?? 0) + Math.round(amount * 100));
  }
  const quoteList: CompanyTimelineQuote[] = quotes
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
        (right.at ?? "").localeCompare(left.at ?? "") ||
        right.number.localeCompare(left.number) ||
        left.id.localeCompare(right.id),
    )
    .slice(0, 5);

  return {
    ok: true,
    data: {
      company: {
        id: row.id,
        name: row.name,
        logoUrl: row.logo_url ?? null,
        phone: row.phone,
        email: row.email,
        website: row.website,
        notes: row.notes,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
      contacts,
      deals,
      quotes: quoteList,
      invoices,
      entries: visible,
      hasMore,
      page,
      showDeals: features.hasPipeline,
      showQuotes: features.hasQuotes,
      showInvoices: features.hasQuotes,
      actions: {
        mainContact: main ? { id: main.id, name: main.name, href: main.href } : null,
        contactsHref: `/contacts?company=${row.id}`,
        dealsHref: features.hasPipeline ? "/pipeline" : null,
        openDealCount: openDeals.length,
        openDealTotals: moneyMapToRows(openDealMap),
        wonDealCount: wonDealsResult.data.length,
        wonDealTotals: moneyMapToRows(wonDealMap),
        openInvoiceCount,
        openOwed: moneyMapToRows(openOwed),
        overdueCount,
        overdueOwed: moneyMapToRows(overdueOwed),
        invoicesHref: features.hasQuotes ? `/invoices?company=${row.id}` : null,
      },
    },
  };
}
