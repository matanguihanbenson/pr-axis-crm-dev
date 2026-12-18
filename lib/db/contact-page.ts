import type { SupabaseClient } from "@supabase/supabase-js";
import { getContact, readActivityPage } from "./contacts";
import { listContactOpportunities } from "./opportunities";
import { query, type Result } from "./result";
import type { Contact } from "./types";

/** The body of a message never leaves this module unmapped. */
const PREVIEW_LIMIT = 80;
const RECENT_EVENTS = 5;

export type ContactMessage = {
  id: string;
  direction: "inbound" | "outbound";
  channel: string;
  at: string;
  preview: string;
};

export type ContactBooking = {
  id: string;
  startsAt: string;
  status: string;
  method: string;
  until: string;
};

export type ContactDeal = {
  id: string;
  title: string;
  href: string;
  stage: string;
  amount: number | null;
  currency: string | null;
  quietDays: number;
  nextAction: string | null;
  actionDue: string | null;
};

export type ContactActivityLine = {
  key: string;
  at: string;
  kind: "message" | "appointment" | "workflow" | "deal" | "review";
  text: string;
  href: string | null;
  failed: boolean;
};

export type ContactPage = {
  contact: Contact;
  nextBooking: ContactBooking | null;
  messages: ContactMessage[];
  deals: ContactDeal[];
  totals: Array<{ currency: string; amount: number }>;
  tags: string[];
  activity: ContactActivityLine[];
  status: string[];
  company: { id: string; name: string } | null;
};

export const CONTACT_EMPTY = {
  booking: "No booking is coming up for this person.",
  messages: "No message has gone to or from this person yet.",
  deals: "This person has no deal.",
  note: "No note has been saved for this person.",
  tags: "No tag is set on this person.",
  activity: "Nothing has happened with this person yet.",
  status: "No status mark has been recorded for this person.",
} as const;

export function previewOf(body: string, limit = PREVIEW_LIMIT): string {
  const flat = body.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit - 1).trimEnd()}…`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Today, 3:00 PM", "Tomorrow, 9:00 AM", "In 4 days, 9:00 AM". */
export function untilWords(startsAt: string, now: Date, timeZone: string): string {
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(startsAt));
  const dayOf = (value: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone }).format(value);
  const days = Math.round(
    (new Date(`${dayOf(new Date(startsAt))}T12:00:00Z`).getTime() -
      new Date(`${dayOf(now)}T12:00:00Z`).getTime()) /
      DAY_MS,
  );
  if (days <= 0) return `Today, ${time}`;
  if (days === 1) return `Tomorrow, ${time}`;
  return `In ${days} days, ${time}`;
}

export function quietDays(updatedAt: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(updatedAt).getTime()) / DAY_MS));
}

export function meetingWords(value: unknown): string {
  if (value && typeof value === "object" && "label" in value) {
    const label = (value as { label?: unknown }).label;
    if (typeof label === "string" && label.trim()) return label.trim();
  }
  return "Appointment";
}

/** The marks the contact row keeps, each said as a plain sentence. */
export function statusWords(contact: Pick<Contact,
  "booked" | "no_show" | "job_done" | "review_left" | "review_link_sent_at" | "replied" | "deleted_at"
>, timeZone: string): string[] {
  const words: string[] = [];
  if (contact.booked) words.push("Has a booking");
  if (contact.no_show) words.push("Did not show for a booking");
  if (contact.job_done) words.push("Job done");
  if (contact.review_left) words.push("Left a review");
  else if (contact.review_link_sent_at) {
    words.push(`Review request sent ${new Intl.DateTimeFormat("en-US", {
      timeZone,
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(contact.review_link_sent_at))}`);
  }
  if (contact.replied) words.push("Has replied");
  if (contact.deleted_at) words.push("Deleted, history kept");
  return words;
}

type BookingRow = {
  id: string;
  starts_at: string;
  status: string;
  meeting_method: unknown;
};

type MessageRow = {
  id: string;
  direction: "inbound" | "outbound";
  channel: string;
  body: string;
  sent_at: string | null;
  created_at: string;
};

export async function getContactPage(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  enabledModuleIds: readonly string[],
  timeZone: string,
  now = new Date(),
  { hasMessages = enabledModuleIds.includes("instant_reply"), hasPipeline = enabledModuleIds.includes("core_crm") } = {},
): Promise<Result<ContactPage | null>> {
  const contact = await getContact(supabase, tenantId, contactId);
  if (!contact.ok) return contact;
  if (!contact.data) return { ok: true, data: null };
  const row = contact.data;

  const [company, booking, messages, deals, timeline] = await Promise.all([
    row.company_id
      ? query<{ id: string; name: string } | null>(() =>
          supabase
            .from("companies")
            .select("id, name")
            .eq("tenant_id", tenantId)
            .eq("id", row.company_id as string)
            .maybeSingle<{ id: string; name: string }>(),
        )
      : Promise.resolve({ ok: true as const, data: null }),
    enabledModuleIds.includes("booking_page") || enabledModuleIds.includes("appointment") ? query<BookingRow | null>(() =>
      supabase
        .from("appointments")
        .select("id, starts_at, status, meeting_method")
        .eq("tenant_id", tenantId)
        .eq("contact_id", contactId)
        .is("deleted_at", null)
        .eq("is_test", false)
        .in("status", ["booked", "confirmed"])
        .gte("starts_at", now.toISOString())
        .order("starts_at", { ascending: true })
        .limit(1)
        .maybeSingle<BookingRow>(),
    ) : Promise.resolve({ ok: true as const, data: null }),
    hasMessages ? query<MessageRow[]>(() =>
      supabase
        .from("messages")
        .select("id, direction, channel, body, sent_at, created_at")
        .eq("tenant_id", tenantId)
        .eq("contact_id", contactId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(5),
    ) : Promise.resolve({ ok: true as const, data: [] }),
    hasPipeline ? listContactOpportunities(supabase, tenantId, contactId) : Promise.resolve({ ok: true as const, data: [] }),
    readActivityPage(supabase, tenantId, { contactId }, enabledModuleIds, undefined, false, RECENT_EVENTS),
  ]);

  if (!company.ok) return company;
  if (!booking.ok) return booking;
  if (!messages.ok) return messages;
  if (!deals.ok) return deals;
  if (!timeline.ok) return timeline;

  const dealRows = deals.data;
  const openDeals = dealRows.filter((deal) => deal.closed_at === null);
  const totals = new Map<string, number>();
  for (const deal of openDeals) {
    if (deal.value_amount == null) continue;
    const currency = deal.value_currency_code ?? "USD";
    totals.set(currency, (totals.get(currency) ?? 0) + Number(deal.value_amount));
  }

  const activity: ContactActivityLine[] = timeline.data.items.map((item) => ({
    key: `${item.kind}-${item.id}`,
    at: item.at,
    kind: item.kind,
    text: item.description ? `${item.title}: ${previewOf(item.description, 70)}` : item.title,
    href:
      item.kind === "appointment" && enabledModuleIds.includes("booking_page")
        ? `/booking/details/${item.id}`
        : item.kind === "message" && hasMessages
          ? `/messages?c=${row.id}`
          : null,
    failed: item.failed,
  }));

  for (const deal of dealRows) {
    activity.push({
      key: `deal-${deal.id}`,
      at: deal.closed_at ?? deal.updated_at,
      kind: "deal",
      text: deal.closed_at
        ? `Deal closed: ${deal.title} · ${deal.stage_name}`
        : `Deal moved to ${deal.stage_name}: ${deal.title}`,
      href: `/pipeline/${deal.id}`,
      failed: false,
    });
  }
  if (row.review_left) {
    activity.push({
      key: "review-left",
      at: row.updated_at,
      kind: "review",
      text: "Left a review",
      href: `/reviews`,
      failed: false,
    });
  } else if (row.review_link_sent_at) {
    activity.push({
      key: "review-asked",
      at: row.review_link_sent_at,
      kind: "review",
      text: "Review request sent",
      href: `/reviews`,
      failed: false,
    });
  }

  const bookingRow = booking.data;
  return {
    ok: true,
    data: {
      contact: row,
      nextBooking: bookingRow
        ? {
            id: bookingRow.id,
            startsAt: bookingRow.starts_at,
            status: bookingRow.status,
            method: meetingWords(bookingRow.meeting_method),
            until: untilWords(bookingRow.starts_at, now, timeZone),
          }
        : null,
      messages: messages.data.map((message) => ({
        id: message.id,
        direction: message.direction,
        channel: message.channel,
        at: message.sent_at ?? message.created_at,
        preview: previewOf(message.body),
      })),
      deals: openDeals.map((deal) => ({
        id: deal.id,
        title: deal.title,
        href: `/pipeline/${deal.id}`,
        stage: deal.stage_name,
        nextAction: deal.closed_at ? null : deal.next_action,
        actionDue: deal.closed_at ? null : deal.action_due,
        amount: deal.value_amount == null ? null : Number(deal.value_amount),
        currency: deal.value_currency_code,
        quietDays: quietDays(deal.updated_at, now),
      })),
      totals: [...totals].map(([currency, amount]) => ({ currency, amount })),
      tags: row.tags ?? [],
      activity: activity
        .toSorted((left, right) => right.at.localeCompare(left.at))
        .slice(0, RECENT_EVENTS),
      status: statusWords(row, timeZone),
      company: company.data,
    },
  };
}
