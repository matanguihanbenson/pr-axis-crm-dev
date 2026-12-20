import type { SupabaseClient } from "@supabase/supabase-js";
import { getCompany } from "./companies";
import { meetingWords, previewOf, quietDays, untilWords } from "./contact-page";
import { query, type Result } from "./result";
import type { Company } from "./types";
import { leadStateLabel } from "@/lib/leads";
import { zonedTimeToUtc } from "@/lib/booking";
import {
  quoteTotalCents,
  quoteView,
  type QuoteAnswerSource,
  type QuoteStatus,
} from "@/lib/quotes-words";
import { todayIn } from "./quotes";

/** The one preview rule for a message body; the contact page owns it. */
export { previewOf };

export type CompanyReach = { kind: "phone" | "email"; value: string };

export type CompanyPerson = {
  id: string;
  name: string;
  href: string;
  jobTitle: string | null;
  email: string | null;
  /** One way to reach the person, or null when no phone or email is stored. */
  reach: CompanyReach | null;
  /** The nearest appointment that has not passed, or null. */
  nextVisitAt: string | null;
  /** The state word, then the engagement mark. Both come from the row. */
  marks: [string, string];
};

export type CompanyQuote = {
  id: string;
  number: string;
  title: string;
  href: string;
  totalCents: number;
  statusWords: string;
  validUntil: string | null;
};

export type CompanyQuoteStats = {
  openCount: number;
  openValueCents: number;
  acceptedCount: number;
  acceptedValueCents: number;
  currency: string | null;
};

export type CompanyRecentEvent = {
  id: string;
  kind: "quote_sent" | "quote_answered" | "visit_booked" | "visit_served" | "person_added";
  at: string;
  sentence: string;
};

export type CompanyDeal = {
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

export type CompanyNextBooking = {
  id: string;
  startsAt: string;
  until: string;
  method: string;
};

export type CompanyMessage = {
  id: string;
  contactId: string;
  who: string;
  whoHref: string;
  direction: "inbound" | "outbound";
  channel: string;
  at: string;
  preview: string;
};

export type CompanyCustomField = { key: string; value: string; person: string };

export type CompanyHeaderFacts = {
  domain: string | null;
  industry: string | null;
  owner: string | null;
};

export type CompanyContent = {
  company: Company;
  header: CompanyHeaderFacts;
  people: CompanyPerson[];
  peopleTotal: number;
  deals: CompanyDeal[];
  /** The open deals in words, or null when none is open. */
  openLine: string | null;
  quotes: CompanyQuote[];
  stats: CompanyQuoteStats;
  recentEvents: CompanyRecentEvent[];
  bookings: { total: number; upcoming: number; next: CompanyNextBooking | null };
  messages: CompanyMessage[];
  about: {
    createdAt: string;
    lastActivityAt: string | null;
    tags: string[];
    customFields: CompanyCustomField[];
  };
};

export const COMPANY_EMPTY = {
  people: "No contacts linked yet.",
  quotes: "No quote is open for this company.",
  deals: "No deals linked yet.",
  bookings: "No appointment is booked for anyone at this company.",
  messages: "No message has gone to or from anyone at this company.",
  activity: "Nothing has happened for this company yet.",
  about: "No tag or custom field is saved for this company yet.",
} as const;

/** The header line under the company name. */
export function customerSinceWords(createdAt: string, timeZone: string): string {
  const day = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    timeZone,
  }).format(new Date(createdAt));
  return `A customer since ${day}.`;
}

/** A sum of quote money in the business currency, including a zero amount. */
export function quoteValueWords(cents: number, currency: string | null): string {
  const code = (currency ?? "USD").toUpperCase() || "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${code} ${(cents / 100).toFixed(2)}`;
  }
}

const FIVE_MESSAGES = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A job title is not a column; it is read from the fields a person already stores. */
export function jobTitleOf(customFields: unknown): string | null {
  if (!isRecord(customFields)) return null;
  for (const key of ["job_title", "title", "role"]) {
    const value = customFields[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/** A company's web domain, read from its website or, when missing, its email. */
export function companyDomain(
  website: string | null | undefined,
  email: string | null | undefined = null,
): string | null {
  const raw = website?.trim() ?? "";
  if (raw) {
    try {
      const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      const host = url.hostname.replace(/^www\./i, "").toLowerCase();
      if (host) return host;
    } catch {
      // An unreadable website falls back to the email address below.
    }
  }
  const address = email?.trim() ?? "";
  const at = address.lastIndexOf("@");
  if (at > 0 && at < address.length - 1) {
    return address.slice(at + 1).toLowerCase().replace(/^www\./i, "");
  }
  return null;
}

/** Industry reads from a saved custom field, if one is stored. */
export function industryOf(customFields: unknown): string | null {
  if (!isRecord(customFields)) return null;
  for (const key of ["industry", "sector"]) {
    const value = customFields[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/** The company industry first, then the first linked person who names one. */
export function companyIndustry(
  companyCustomFields: unknown,
  peopleCustomFields: readonly unknown[] = [],
): string | null {
  const own = industryOf(companyCustomFields);
  if (own) return own;
  for (const fields of peopleCustomFields) {
    const value = industryOf(fields);
    if (value) return value;
  }
  return null;
}

/** The linked person whose role is Owner, or null when nobody has that role. */
export function companyOwner(
  people: ReadonlyArray<{ name: string; jobTitle: string | null }>,
): string | null {
  const owner = people.find((person) => person.jobTitle?.trim().toLowerCase() === "owner");
  return owner?.name ?? null;
}

/** Two marks per person: the state word, then how they answered. */
export function personMarks(
  lifecycle: string,
  marks: { replied: boolean; booked: boolean; no_show: boolean },
): [string, string] {
  const answer = marks.replied
    ? "Replied"
    : marks.booked
      ? "Booked"
      : marks.no_show
        ? "No show"
        : "No reply yet";
  return [leadStateLabel(lifecycle), answer];
}

/** A deal amount with no trailing cents when the cents are zero. */
export function companyMoney(amount: number, currency: string | null): string {
  const code = (currency ?? "USD").toUpperCase() || "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${code} ${amount}`;
  }
}

export type OpenDealRow = {
  closed: boolean;
  amount: number | null;
  currency: string | null;
};

/** A closed deal is not open, and a deal with no value adds nothing. */
export function openDealTotals(rows: OpenDealRow[]): Array<{ currency: string; amount: number }> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.closed || row.amount == null) continue;
    const currency = (row.currency ?? "USD").toUpperCase();
    totals.set(currency, (totals.get(currency) ?? 0) + row.amount);
  }
  return [...totals].map(([currency, amount]) => ({ currency, amount }));
}

export function openDealLine(
  count: number,
  totals: Array<{ currency: string; amount: number }>,
): string | null {
  if (count === 0 || totals.length === 0) return null;
  const value = totals.map((total) => companyMoney(total.amount, total.currency)).join(" + ");
  return `${count} open deal${count === 1 ? "" : "s"}, ${value} in total`;
}

type PersonRow = {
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
  last_activity_at: string | null;
  created_at: string;
};

/** A joined row comes back as one row or as a one-row list. */
type Joined<T> = T | T[] | null;

function joined<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type DealRow = {
  id: string;
  title: string;
  pipeline_id: string;
  value_amount: number | string | null;
  value_currency_code: string | null;
  expected_close_date: string | null;
  closed_at: string | null;
  updated_at: string;
  stage: Joined<{ name: string }>;
};

type BookingRow = { id: string; starts_at: string; meeting_method: unknown };

type QuoteRow = {
  id: string;
  number: string;
  title: string;
  status: QuoteStatus;
  valid_until: string | null;
  decided_at: string | null;
  sent_at: string | null;
  answer_source: QuoteAnswerSource | null;
  created_at: string;
  lines: Array<{ quantity: number; unit_price_cents: number }> | null;
};

type QuoteActivityRow = {
  id: string;
  number: string;
  title: string;
  status: QuoteStatus;
  sent_at: string | null;
  decided_at: string | null;
};

type UpcomingVisitRow = { id: string; contact_id: string; starts_at: string | null };

type VisitActivityRow = {
  id: string;
  starts_at: string | null;
  booking_date?: string | null;
  created_at: string;
  contacts: Joined<{ name: string }>;
};

type MessageRow = {
  id: string;
  contact_id: string;
  direction: "inbound" | "outbound";
  channel: string;
  body: string;
  sent_at: string | null;
  created_at: string;
  contacts: Joined<{ id: string; name: string; lifecycle: string }>;
};

/**
 * The whole company in seven reads: the row, its people, its deals, two counts
 * and the next appointment, and the last five messages. Each read names the
 * business and the company, so another business's id finds nothing.
 */
export async function getCompanyContent(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
  enabledModuleIds: readonly string[],
  timeZone: string,
  currency: string | null = null,
  now = new Date(),
): Promise<Result<CompanyContent | null>> {
  const company = await getCompany(supabase, tenantId, companyId);
  if (!company.ok) return company;
  if (!company.data) return { ok: true, data: null };
  const record = company.data;

  const bookingOn = enabledModuleIds.includes("appointment");
  const messageOn = enabledModuleIds.includes("instant_reply");
  const today = todayIn(timeZone, now);
  const year = Number(today.slice(0, 4));
  const yearStart = zonedTimeToUtc(`${year}-01-01`, "00:00", timeZone).toISOString();
  const nextYearStart = zonedTimeToUtc(`${year + 1}-01-01`, "00:00", timeZone).toISOString();

  const [
    deals,
    people,
    bookingTotal,
    bookingUpcoming,
    nextBooking,
    messages,
    openQuotes,
    acceptedQuotes,
    quotesSent,
    quotesAnswered,
    upcomingVisits,
    visitsBooked,
    visitsServed,
  ] = await Promise.all([
    query<DealRow[]>(() =>
      supabase
        .from("opportunities")
        .select(
          "id, title, pipeline_id, value_amount, value_currency_code, expected_close_date, closed_at, updated_at, contact:contacts!inner(company_id), stage:pipeline_stages(name)",
        )
        .eq("tenant_id", tenantId)
        .eq("contacts.company_id", companyId)
        .order("updated_at", { ascending: false }),
    ),
    query<PersonRow[]>(() =>
      supabase
        .from("contacts")
        .select(
          "id, name, phone, email, lifecycle, replied, booked, no_show, custom_fields, tags, last_activity_at, created_at",
        )
        .eq("tenant_id", tenantId)
        .eq("company_id", companyId)
        .is("deleted_at", null)
        .order("name", { ascending: true }),
    ),
    bookingOn
      ? query<number>(async () => {
          const { count, error } = await supabase
            .from("appointments")
            .select("id, contacts!inner(company_id)", { count: "exact", head: true })
            .eq("tenant_id", tenantId)
            .eq("contacts.company_id", companyId)
            .neq("status", "cancelled")
            .eq("is_test", false);
          return { data: error ? null : (count ?? 0), error };
        })
      : Promise.resolve({ ok: true as const, data: 0 }),
    bookingOn
      ? query<number>(async () => {
          const { count, error } = await supabase
            .from("appointments")
            .select("id, contacts!inner(company_id)", { count: "exact", head: true })
            .eq("tenant_id", tenantId)
            .eq("contacts.company_id", companyId)
            .neq("status", "cancelled")
            .eq("is_test", false)
            .gte("starts_at", now.toISOString());
          return { data: error ? null : (count ?? 0), error };
        })
      : Promise.resolve({ ok: true as const, data: 0 }),
    bookingOn
      ? query<BookingRow | null>(() =>
          supabase
            .from("appointments")
            .select("id, starts_at, meeting_method, contacts!inner(company_id)")
            .eq("tenant_id", tenantId)
            .eq("contacts.company_id", companyId)
            .neq("status", "cancelled")
            .eq("is_test", false)
            .gte("starts_at", now.toISOString())
            .order("starts_at", { ascending: true })
            .limit(1)
            .maybeSingle<BookingRow>(),
        )
      : Promise.resolve({ ok: true as const, data: null }),
    messageOn
      ? query<MessageRow[]>(() =>
          supabase
            .from("messages")
            .select(
              "id, contact_id, direction, channel, body, sent_at, created_at, contacts!inner(id, name, lifecycle, company_id)",
            )
            .eq("tenant_id", tenantId)
            .eq("contacts.company_id", companyId)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(FIVE_MESSAGES),
        )
      : Promise.resolve({ ok: true as const, data: [] as MessageRow[] }),
    query<QuoteRow[]>(() =>
      supabase
        .from("quotes")
        .select(
          "id, number, title, status, valid_until, decided_at, sent_at, answer_source, created_at, contact:contacts!inner(company_id), lines:quote_lines(quantity, unit_price_cents)",
        )
        .eq("tenant_id", tenantId)
        .eq("contacts.company_id", companyId)
        .in("status", ["draft", "sent"])
        .order("created_at", { ascending: false })
        .order("id", { ascending: false }),
    ),
    query<QuoteRow[]>(() =>
      supabase
        .from("quotes")
        .select(
          "id, number, title, status, valid_until, decided_at, sent_at, answer_source, created_at, contact:contacts!inner(company_id), lines:quote_lines(quantity, unit_price_cents)",
        )
        .eq("tenant_id", tenantId)
        .eq("contacts.company_id", companyId)
        .eq("status", "accepted")
        .gte("decided_at", yearStart)
        .lt("decided_at", nextYearStart),
    ),
    query<QuoteActivityRow[]>(() =>
      supabase
        .from("quotes")
        .select("id, number, title, status, sent_at, decided_at, contact:contacts!inner(company_id)")
        .eq("tenant_id", tenantId)
        .eq("contacts.company_id", companyId)
        .not("sent_at", "is", null)
        .order("sent_at", { ascending: false })
        .limit(5),
    ),
    query<QuoteActivityRow[]>(() =>
      supabase
        .from("quotes")
        .select("id, number, title, status, sent_at, decided_at, contact:contacts!inner(company_id)")
        .eq("tenant_id", tenantId)
        .eq("contacts.company_id", companyId)
        .in("status", ["accepted", "declined"])
        .not("decided_at", "is", null)
        .order("decided_at", { ascending: false })
        .limit(5),
    ),
    query<UpcomingVisitRow[]>(() =>
      supabase
        .from("appointments")
        .select("id, contact_id, starts_at, contacts!inner(name, company_id)")
        .eq("tenant_id", tenantId)
        .eq("contacts.company_id", companyId)
        .eq("is_test", false)
        .is("deleted_at", null)
        .in("status", ["booked", "confirmed"])
        .gte("starts_at", now.toISOString())
        .order("starts_at", { ascending: true })
        .limit(500),
    ),
    query<VisitActivityRow[]>(() =>
      supabase
        .from("appointments")
        .select("id, starts_at, booking_date, created_at, contacts!inner(name, company_id)")
        .eq("tenant_id", tenantId)
        .eq("contacts.company_id", companyId)
        .eq("is_test", false)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(5),
    ),
    query<VisitActivityRow[]>(() =>
      supabase
        .from("appointments")
        .select("id, starts_at, booking_date, created_at, contacts!inner(name, company_id)")
        .eq("tenant_id", tenantId)
        .eq("contacts.company_id", companyId)
        .eq("is_test", false)
        .is("deleted_at", null)
        .eq("status", "completed")
        .order("starts_at", { ascending: false, nullsFirst: false })
        .limit(5),
    ),
  ]);

  if (!people.ok) return people;
  if (!deals.ok) return deals;
  if (!bookingTotal.ok) return bookingTotal;
  if (!bookingUpcoming.ok) return bookingUpcoming;
  if (!nextBooking.ok) return nextBooking;
  if (!messages.ok) return messages;
  if (!openQuotes.ok) return openQuotes;
  if (!acceptedQuotes.ok) return acceptedQuotes;
  if (!quotesSent.ok) return quotesSent;
  if (!quotesAnswered.ok) return quotesAnswered;
  if (!upcomingVisits.ok) return upcomingVisits;
  if (!visitsBooked.ok) return visitsBooked;
  if (!visitsServed.ok) return visitsServed;

  const personRows = people.data;
  const dealRows = deals.data;
  const mappedPeople = personRows.map((person) => ({
    name: person.name,
    jobTitle: jobTitleOf(person.custom_fields),
  }));

  const tags = [...new Set(personRows.flatMap((person) => person.tags ?? []))].toSorted();
  const customFields: CompanyCustomField[] = [];
  for (const person of personRows) {
    if (!isRecord(person.custom_fields)) continue;
    for (const [key, value] of Object.entries(person.custom_fields)) {
      if (value == null || value === "") continue;
      const text = typeof value === "string" ? value : JSON.stringify(value);
      customFields.push({ key, value: text, person: person.name });
    }
  }

  const activityDates = personRows
    .map((person) => person.last_activity_at)
    .filter((value): value is string => !!value);
  const lastActivityAt = [record.updated_at, ...activityDates].toSorted().at(-1) ?? null;

  const openRows: OpenDealRow[] = dealRows.map((deal) => ({
    closed: deal.closed_at !== null,
    amount: deal.value_amount == null ? null : Number(deal.value_amount),
    currency: deal.value_currency_code,
  }));

  const nextVisitByContact = new Map<string, string>();
  for (const visit of upcomingVisits.data) {
    if (!visit.starts_at || nextVisitByContact.has(visit.contact_id)) continue;
    nextVisitByContact.set(visit.contact_id, visit.starts_at);
  }

  const quoteTotal = (row: QuoteRow) =>
    quoteTotalCents(
      (row.lines ?? []).map((line) => ({
        description: "",
        quantity: Number(line.quantity),
        unitPriceCents: line.unit_price_cents,
      })),
    );
  const openQuoteRows = openQuotes.data.filter((row) => {
    const view = quoteView(row.status, row.valid_until, today, row.answer_source);
    return !view.expired && (row.status === "draft" || row.status === "sent");
  });
  const openQuoteValue = openQuoteRows.reduce((sum, row) => sum + quoteTotal(row), 0);
  const acceptedQuoteValue = acceptedQuotes.data.reduce((sum, row) => sum + quoteTotal(row), 0);

  const events: CompanyRecentEvent[] = [];
  for (const quote of quotesSent.data) {
    if (!quote.sent_at) continue;
    events.push({
      id: `quote-sent-${quote.id}`,
      kind: "quote_sent",
      at: quote.sent_at,
      sentence: `Quote ${quote.number} was sent: ${quote.title}.`,
    });
  }
  for (const quote of quotesAnswered.data) {
    if (!quote.decided_at) continue;
    events.push({
      id: `quote-answered-${quote.id}`,
      kind: "quote_answered",
      at: quote.decided_at,
      sentence: `Quote ${quote.number} was ${
        quote.status === "accepted" ? "accepted" : "declined"
      }: ${quote.title}.`,
    });
  }
  for (const visit of visitsBooked.data) {
    events.push({
      id: `visit-booked-${visit.id}`,
      kind: "visit_booked",
      at: visit.created_at,
      sentence: `Visit booked for ${joined(visit.contacts)?.name ?? "someone"}.`,
    });
  }
  for (const visit of visitsServed.data) {
    const at =
      visit.starts_at ?? (visit.booking_date ? `${visit.booking_date}T12:00:00Z` : visit.created_at);
    events.push({
      id: `visit-served-${visit.id}`,
      kind: "visit_served",
      at,
      sentence: `Visit served for ${joined(visit.contacts)?.name ?? "someone"}.`,
    });
  }
  for (const person of personRows) {
    events.push({
      id: `person-added-${person.id}`,
      kind: "person_added",
      at: person.created_at,
      sentence: `${person.name} was added.`,
    });
  }
  events.sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id),
  );

  const next = nextBooking.data;
  return {
    ok: true,
    data: {
      company: record,
      header: {
        domain: companyDomain(record.website, record.email),
        industry: companyIndustry(
          (record as { custom_fields?: unknown }).custom_fields,
          personRows.map((person) => person.custom_fields),
        ),
        owner: companyOwner(mappedPeople),
      },
      people: personRows.map((person) => ({
        id: person.id,
        name: person.name,
        href: person.lifecycle === "won" ? `/contacts/${person.id}` : `/leads/${person.id}`,
        jobTitle: jobTitleOf(person.custom_fields),
        email: person.email?.trim() || null,
        reach: person.phone?.trim()
          ? { kind: "phone" as const, value: person.phone.trim() }
          : person.email?.trim()
            ? { kind: "email" as const, value: person.email.trim() }
            : null,
        nextVisitAt: nextVisitByContact.get(person.id) ?? null,
        marks: personMarks(person.lifecycle, person),
      })),
      peopleTotal: personRows.length,
      deals: dealRows.map((deal) => ({
        id: deal.id,
        title: deal.title,
        href: `/pipeline?pipeline=${deal.pipeline_id}&q=${encodeURIComponent(deal.title)}`,
        stage: joined(deal.stage)?.name ?? "No stage",
        amount: deal.value_amount == null ? null : Number(deal.value_amount),
        currency: deal.value_currency_code,
        expectedClose: deal.expected_close_date,
        quietDays: quietDays(deal.updated_at, now),
        open: deal.closed_at === null,
      })),
      openLine: openDealLine(
        openRows.filter((row) => !row.closed).length,
        openDealTotals(openRows),
      ),
      quotes: openQuoteRows.slice(0, 5).map((row) => {
        const view = quoteView(row.status, row.valid_until, today, row.answer_source);
        return {
          id: row.id,
          number: row.number,
          title: row.title,
          href: `/quotes/${row.id}`,
          totalCents: quoteTotal(row),
          statusWords: view.statusWords,
          validUntil: row.valid_until,
        };
      }),
      stats: {
        openCount: openQuoteRows.length,
        openValueCents: openQuoteValue,
        acceptedCount: acceptedQuotes.data.length,
        acceptedValueCents: acceptedQuoteValue,
        currency,
      },
      recentEvents: events.slice(0, 5),
      bookings: {
        total: bookingTotal.data,
        upcoming: bookingUpcoming.data,
        next: next
          ? {
              id: next.id,
              startsAt: next.starts_at,
              until: untilWords(next.starts_at, now, timeZone),
              method: meetingWords(next.meeting_method),
            }
          : null,
      },
      messages: messages.data.map((message) => {
        const contact = joined(message.contacts);
        return {
          id: message.id,
          contactId: message.contact_id,
          who: contact?.name ?? "Someone",
          whoHref:
            contact?.lifecycle === "won"
              ? `/contacts/${message.contact_id}`
              : `/leads/${message.contact_id}`,
          direction: message.direction,
          channel: message.channel,
          at: message.sent_at ?? message.created_at,
          preview: previewOf(message.body),
        };
      }),
      about: {
        createdAt: record.created_at,
        lastActivityAt,
        tags,
        customFields: customFields.slice(0, 20),
      },
    },
  };
}
