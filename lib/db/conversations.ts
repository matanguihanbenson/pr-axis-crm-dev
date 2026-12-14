import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

/** A body never leaves this module as the full text on the list. */
const PREVIEW_LIMIT = 80;

export type ConversationFilter = "all" | "unread" | "reply";

export type ConversationSummary = {
  key: string;
  kind: "person" | "team";
  contactId: string | null;
  name: string;
  company: string | null;
  channel: string;
  preview: string;
  at: string;
  unread: number;
  needsReply: boolean;
};

export type ThreadMessage = {
  id: string;
  direction: "inbound" | "outbound";
  channel: string;
  body: string;
  at: string;
  status: string;
  failed: boolean;
};

export type ConversationSide = {
  booking: { id: string; at: string; when: string; method: string } | null;
  deal: { id: string; title: string; stage: string; value: string; href: string } | null;
  lastThing: { text: string; at: string; href: string | null } | null;
};

export type ConversationThread = {
  key: string;
  kind: "person" | "team";
  contact: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    company: { id: string; name: string } | null;
  } | null;
  messages: ThreadMessage[];
  side: ConversationSide | null;
};

export function previewOf(body: string, limit = PREVIEW_LIMIT): string {
  const flat = body.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit - 1).trimEnd()}…`;
}

/**
 * Input is newest first. A reply is needed only when the newest message came
 * in: one outbound message after it settles the thread.
 */
export function needsReplyIn(
  messages: Array<{ direction: "inbound" | "outbound" }>,
): boolean {
  return messages[0]?.direction === "inbound";
}

export function unreadIn(
  messages: Array<{ direction: "inbound" | "outbound" }>,
): number {
  let count = 0;
  for (const message of messages) {
    if (message.direction === "outbound") break;
    count += 1;
  }
  return count;
}

type MessageRow = {
  id: string;
  contact_id: string;
  channel: string;
  direction: "inbound" | "outbound";
  body: string;
  sent_at: string | null;
  created_at: string;
};

type Company = { id: string; name: string };

type ContactRow = { id: string; name: string; company: Company | Company[] | null };

type TeamRow = { id: string; sender_name: string; body: string; created_at: string };

function oneOf<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function sentAt(message: { sent_at: string | null; created_at: string }): string {
  return message.sent_at ?? message.created_at;
}

/**
 * The conversation list: newest message per person, plus the team thread. Three
 * reads whatever the number of rows. The body is cut to a preview here and
 * never leaves this module in full.
 */
export async function getConversations(
  supabase: SupabaseClient,
  tenantId: string,
  filter: ConversationFilter,
  search: string,
): Promise<Result<ConversationSummary[]>> {
  const [messages, team] = await Promise.all([
    query<MessageRow[]>(() =>
      supabase
        .from("messages")
        .select("id, contact_id, channel, direction, body, sent_at, created_at")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("is_test", false)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(400),
    ),
    query<TeamRow[]>(() =>
      supabase
        .from("team_messages")
        .select("id, sender_name, body, created_at")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(25),
    ),
  ]);
  if (!messages.ok) return messages;
  // The team feed is a side row: a refused read leaves the customer
  // conversations on the page instead of failing all of them.
  const teamRows: TeamRow[] = team.ok ? team.data : [];

  const byContact = new Map<string, MessageRow[]>();
  for (const message of messages.data) {
    const list = byContact.get(message.contact_id) ?? [];
    list.push(message);
    byContact.set(message.contact_id, list);
  }
  const ids = [...byContact.keys()];
  const contacts = ids.length
    ? await query<ContactRow[]>(() =>
        supabase
          .from("contacts")
          .select("id, name, company:companies(id, name)")
          .eq("tenant_id", tenantId)
          .in("id", ids),
      )
    : { ok: true as const, data: [] as ContactRow[] };
  if (!contacts.ok) return contacts;

  const term = search.trim().toLowerCase();
  const nameOf = new Map(contacts.data.map((row) => [row.id, row]));
  const rows: ConversationSummary[] = [];

  for (const [contactId, list] of byContact) {
    const contact = nameOf.get(contactId);
    const newest = [...list].sort((left, right) => sentAt(right).localeCompare(sentAt(left))).at(0);
    if (!contact || !newest) continue;
    const company = oneOf(contact.company);
    rows.push({
      key: contactId,
      kind: "person",
      contactId,
      name: contact.name,
      company: company?.name ?? null,
      channel: newest.channel,
      preview: previewOf(newest.body),
      at: sentAt(newest),
      unread: unreadIn(list),
      needsReply: needsReplyIn(list),
    });
  }

  const newestTeam = teamRows[0];
  if (newestTeam) {
    rows.push({
      key: "team",
      kind: "team",
      contactId: null,
      name: "Team messages",
      company: null,
      channel: "team",
      preview: previewOf(newestTeam.body),
      at: newestTeam.created_at,
      unread: 0,
      needsReply: false,
    });
  }

  const filtered = rows
    .filter((row) =>
      filter === "unread" ? row.unread > 0 : filter === "reply" ? row.needsReply : true,
    )
    .filter((row) => {
      if (!term) return true;
      if (row.name.toLowerCase().includes(term)) return true;
      if (row.company?.toLowerCase().includes(term)) return true;
      const list = row.contactId ? (byContact.get(row.contactId) ?? []) : teamRows;
      return list.some((message) => message.body.toLowerCase().includes(term));
    })
    .sort((left, right) => right.at.localeCompare(left.at))
    .slice(0, 50);

  return { ok: true, data: filtered };
}

function untilWords(startsAt: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(startsAt));
}

/**
 * One conversation: its messages in order, and for a person the next booking,
 * the newest open deal and the latest thing that happened. Five reads at most.
 */
export async function getConversation(
  supabase: SupabaseClient,
  tenantId: string,
  key: string,
  timeZone: string,
  now = new Date(),
): Promise<Result<ConversationThread | null>> {
  if (key === "team") {
    const team = await query<TeamRow[]>(() =>
      supabase
        .from("team_messages")
        .select("id, sender_name, body, created_at")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: true })
        .limit(200),
    );
    if (!team.ok) return team;
    if (!team.data.length) return { ok: true, data: null };
    return {
      ok: true,
      data: {
        key: "team",
        kind: "team",
        contact: null,
        messages: team.data.map((row) => ({
          id: row.id,
          direction: "outbound" as const,
          channel: "team",
          body: `${row.sender_name}: ${row.body}`,
          at: row.created_at,
          status: "sent",
          failed: false,
        })),
        side: null,
      },
    };
  }

  const contact = await query<{
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    last_activity_at: string | null;
    company: Company | Company[] | null;
  } | null>(() =>
    supabase
      .from("contacts")
      .select("id, name, phone, email, last_activity_at, company:companies(id, name)")
      .eq("tenant_id", tenantId)
      .eq("id", key)
      .maybeSingle(),
  );
  if (!contact.ok) return contact;
  if (!contact.data) return { ok: true, data: null };
  const row = contact.data;

  type FullRow = MessageRow & { status: string };
  const [messages, booking, deal] = await Promise.all([
    query<FullRow[]>(() =>
      supabase
        .from("messages")
        .select(
          "id, contact_id, channel, direction, body, sent_at, created_at, status",
        )
        .eq("tenant_id", tenantId)
        .eq("contact_id", key)
        .is("deleted_at", null)
        .eq("is_test", false)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(200),
    ),
    query<{ id: string; starts_at: string; meeting_method: unknown } | null>(() =>
      supabase
        .from("appointments")
        .select("id, starts_at, meeting_method")
        .eq("tenant_id", tenantId)
        .eq("contact_id", key)
        .is("deleted_at", null)
        .neq("status", "cancelled")
        .gte("starts_at", now.toISOString())
        .order("starts_at", { ascending: true })
        .limit(1)
        .maybeSingle(),
    ),
    query<{
      id: string;
      title: string;
      pipeline_id: string;
      updated_at: string;
      value_amount: number | null;
      value_currency_code: string | null;
      stage: { name: string } | { name: string }[] | null;
    } | null>(() =>
      supabase
        .from("opportunities")
        .select(
          "id, title, pipeline_id, updated_at, value_amount, value_currency_code, stage:pipeline_stages(name)",
        )
        .eq("tenant_id", tenantId)
        .eq("contact_id", key)
        .is("closed_at", null)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ),
  ]);
  if (!messages.ok) return messages;
  if (!booking.ok) return booking;
  if (!deal.ok) return deal;

  const thread: ThreadMessage[] = messages.data.map((message) => ({
    id: message.id,
    direction: message.direction,
    channel: message.channel,
    body: message.body,
    at: sentAt(message),
    status: message.status,
    failed: message.status === "failed" || message.status === "bounced",
  }));

  const method = booking.data?.meeting_method;
  const dealStage = deal.data ? oneOf(deal.data.stage) : null;
  const lastMessage = thread.at(-1);
  const lastThings = [
    lastMessage ? { text: "Last message", at: lastMessage.at, href: null } : null,
    row.last_activity_at
      ? { text: "Last activity", at: row.last_activity_at, href: null }
      : null,
    deal.data
      ? {
          text: `Deal: ${deal.data.title}`,
          at: deal.data.updated_at,
          href: `/pipeline?pipeline=${deal.data.pipeline_id}&q=${encodeURIComponent(deal.data.title)}`,
        }
      : null,
  ].filter((item): item is { text: string; at: string; href: string | null } => item !== null);

  const company = oneOf(row.company);
  return {
    ok: true,
    data: {
      key,
      kind: "person",
      contact: {
        id: row.id,
        name: row.name,
        phone: row.phone,
        email: row.email,
        company,
      },
      messages: thread,
      side: {
        booking: booking.data
          ? {
              id: booking.data.id,
              at: booking.data.starts_at,
              when: untilWords(booking.data.starts_at, timeZone),
              method:
                method &&
                typeof method === "object" &&
                "label" in method &&
                typeof (method as { label?: unknown }).label === "string"
                  ? String((method as { label: string }).label)
                  : "Appointment",
            }
          : null,
        deal: deal.data
          ? {
              id: deal.data.id,
              title: deal.data.title,
              stage: dealStage?.name ?? "Open",
              value:
                deal.data.value_amount == null
                  ? "No value"
                  : `${deal.data.value_currency_code ?? ""} ${Number(
                      deal.data.value_amount,
                    ).toLocaleString("en-US")}`.trim(),
              href: `/pipeline?pipeline=${deal.data.pipeline_id}&q=${encodeURIComponent(deal.data.title)}`,
            }
          : null,
        lastThing:
          lastThings.sort((left, right) => right.at.localeCompare(left.at))[0] ?? null,
      },
    },
  };
}
