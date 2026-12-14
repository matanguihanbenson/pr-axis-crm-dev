import type { SupabaseClient } from "@supabase/supabase-js";
import { getCompany } from "./companies";
import { meetingWords, previewOf, quietDays, untilWords } from "./contact-page";
import { query, type Result } from "./result";
import type { Company } from "./types";
import { leadStateLabel } from "@/lib/leads";

/** The one preview rule for a message body; the contact page owns it. */
export { previewOf };

export type CompanyPerson = {
  id: string;
  name: string;
  href: string;
  jobTitle: string | null;
  /** The state word, then the engagement mark. Both come from the row. */
  marks: [string, string];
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

export type CompanyContent = {
  company: Company;
  people: CompanyPerson[];
  peopleTotal: number;
  deals: CompanyDeal[];
  /** The open deals in words, or null when none is open. */
  openLine: string | null;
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
  people: "No one works at this company yet.",
  deals: "This company has no deal.",
  bookings: "No appointment is booked for anyone at this company.",
  messages: "No message has gone to or from anyone at this company.",
  about: "No tag or custom field is saved for this company yet.",
} as const;

const TEN_PEOPLE = 10;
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
  lifecycle: string;
  replied: boolean;
  booked: boolean;
  no_show: boolean;
  custom_fields: unknown;
  tags: string[] | null;
  last_activity_at: string | null;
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
  now = new Date(),
): Promise<Result<CompanyContent | null>> {
  const company = await getCompany(supabase, tenantId, companyId);
  if (!company.ok) return company;
  if (!company.data) return { ok: true, data: null };
  const record = company.data;

  const bookingOn = enabledModuleIds.includes("appointment");
  const messageOn = enabledModuleIds.includes("instant_reply");

  const [deals, people, bookingTotal, bookingUpcoming, nextBooking, messages] = await Promise.all([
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
          "id, name, lifecycle, replied, booked, no_show, custom_fields, tags, last_activity_at",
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
  ]);

  if (!people.ok) return people;
  if (!deals.ok) return deals;
  if (!bookingTotal.ok) return bookingTotal;
  if (!bookingUpcoming.ok) return bookingUpcoming;
  if (!nextBooking.ok) return nextBooking;
  if (!messages.ok) return messages;

  const personRows = people.data;
  const dealRows = deals.data;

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

  const next = nextBooking.data;
  return {
    ok: true,
    data: {
      company: record,
      people: personRows.slice(0, TEN_PEOPLE).map((person) => ({
        id: person.id,
        name: person.name,
        href: person.lifecycle === "won" ? `/contacts/${person.id}` : `/leads/${person.id}`,
        jobTitle: jobTitleOf(person.custom_fields),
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
