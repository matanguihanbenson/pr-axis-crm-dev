import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  bookingDay,
  notificationClock,
  notificationDay,
  notificationTime,
  teamNoticeCopy,
  teamNoticeHref,
  type NotificationItem,
  type TeamNoticeAudience,
  type TeamNoticeKind,
  type TeamNoticeRole,
} from "@/lib/notifications";
import { readOrNull } from "./result";

const PER_SOURCE = 8;
const FEED_LIMIT = 20;

type WithTime = { item: NotificationItem; at: string };

function feed(entries: WithTime[]): NotificationItem[] {
  return entries
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, FEED_LIMIT)
    .map(({ item }) => item);
}

function bodyPreview(body: string | null): string {
  const text = (body ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "No message text.";
  return text.length > 140 ? `${text.slice(0, 137)}...` : text;
}

/**
 * The real notifications a client can act on: unread messages, new contacts,
 * new bookings and the person's own team notices. A module that is off
 * contributes nothing, because its screen is not in the nav. Each source is cut
 * to eight rows and the feed to twenty. A removed person can pass no tenant to
 * read their own notice.
 */
export async function getClientNotificationFeed(
  supabase: SupabaseClient,
  tenantId: string | null,
  enabledModuleIds: readonly string[],
  timeZone?: string | null,
  userId?: string,
): Promise<NotificationItem[]> {
  const contactsOn = tenantId !== null && enabledModuleIds.includes("core_crm");
  const messagesOn = tenantId !== null && enabledModuleIds.includes("instant_reply");
  const bookingOn = tenantId !== null && enabledModuleIds.includes("booking_page");
  const resolvedUserId =
    userId ?? (await supabase.auth.getUser()).data.user?.id ?? null;

  const [contacts, messages, bookings, notices] = await Promise.all([
    contactsOn && tenantId !== null
      ? readOrNull<Array<{ id: string; name: string; email: string | null; phone: string | null; created_at: string }>>(
          "notification feed read failed",
          () =>
            supabase
              .from("contacts")
              .select("id, name, email, phone, created_at")
              .eq("tenant_id", tenantId)
              .is("deleted_at", null)
              .order("created_at", { ascending: false })
              .limit(PER_SOURCE),
        )
      : null,
    messagesOn && tenantId !== null
      ? readOrNull<Array<{ id: string; label: string | null; body: string | null; created_at: string }>>(
          "notification feed read failed",
          () =>
            supabase
              .from("inbox_messages")
              .select("id, label, body, created_at")
              .eq("tenant_id", tenantId)
              .eq("unread", true)
              .order("created_at", { ascending: false })
              .limit(PER_SOURCE),
        )
      : null,
    bookingOn && tenantId !== null
      ? readOrNull<
          Array<{
            id: string;
            title: string;
            starts_at: string | null;
            ends_at: string | null;
            booking_date: string | null;
            status: string;
            meeting_method: { label?: string; details?: string } | null;
            notes: string | null;
            created_at: string;
            contacts: Array<{ name: string; email: string | null; phone: string | null }> | null;
          }>
        >("notification feed read failed", () =>
          supabase
            .from("appointments")
            .select(
              "id, title, starts_at, ends_at, booking_date, status, meeting_method, notes, created_at, contacts(name, email, phone)",
            )
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .eq("is_test", false)
            .neq("status", "cancelled")
            .order("created_at", { ascending: false })
            .limit(PER_SOURCE),
        )
      : null,
    resolvedUserId
      ? readOrNull<
          Array<{
            id: string;
            kind: TeamNoticeKind;
            audience: TeamNoticeAudience;
            business_name: string;
            role: TeamNoticeRole;
            reason: string | null;
            created_at: string;
          }>
        >("notification feed read failed", () =>
          // Personal notice rows: my_team_notices returns only the signed-in recipient's own rows across any business.
          supabase.rpc("my_team_notices"),
        )
      : null,
  ]);

  const entries: WithTime[] = [];

  for (const row of notices?.data ?? []) {
    const copy = teamNoticeCopy({
      kind: row.kind,
      audience: row.audience,
      businessName: row.business_name,
      role: row.role,
      reason: row.reason,
    });
    entries.push({
      at: row.created_at,
      item: {
        id: `notice-${row.id}`,
        href: teamNoticeHref(row.kind, row.audience),
        label: copy.label,
        detail: copy.detail,
        kind: "notice",
        source: "Team",
        time: notificationTime(row.created_at, timeZone),
        unread: true,
      },
    });
  }

  for (const row of contacts?.data ?? []) {
    entries.push({
      at: row.created_at,
      item: {
        id: `contact-${row.id}`,
        href: `/contacts/${row.id}`,
        label: `New contact: ${row.name}`,
        detail: [row.email, row.phone].filter(Boolean).join(" · ") || "No email or phone yet.",
        kind: "notice",
        source: "Contacts",
        time: notificationTime(row.created_at, timeZone),
        unread: true,
      },
    });
  }

  for (const row of messages?.data ?? []) {
    entries.push({
      at: row.created_at,
      item: {
        id: `message-${row.id}`,
        href: "/messages",
        label: row.label?.trim() || "New message",
        detail: bodyPreview(row.body),
        body: row.body?.trim() || undefined,
        kind: "email",
        source: "Messages",
        time: notificationTime(row.created_at, timeZone),
        unread: true,
      },
    });
  }

  for (const row of bookings?.data ?? []) {
    // An untyped select reports a to-one embed as an array, so read its first row.
    const contact = row.contacts?.[0] ?? null;
    const start = row.starts_at;
    const end = row.ends_at;
    const durationMinutes =
      start && end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 60_000)) : 0;

    const fields: Array<{ label: string; value: string }> = [];
    if (contact?.name) fields.push({ label: "Contact", value: contact.name });
    if (contact?.email) fields.push({ label: "Email", value: contact.email });
    if (contact?.phone) fields.push({ label: "Phone", value: contact.phone });
    fields.push({
      label: "Date",
      value: start ? notificationDay(start, timeZone) : row.booking_date ? bookingDay(row.booking_date) : "Not set",
    });
    fields.push({
      label: "Time",
      value: start
        ? end
          ? `${notificationClock(start, timeZone)} to ${notificationClock(end, timeZone)}`
          : notificationClock(start, timeZone)
        : "All day",
    });
    if (durationMinutes > 0) {
      const hours = Math.floor(durationMinutes / 60);
      const minutes = durationMinutes % 60;
      fields.push({
        label: "Duration",
        value: [hours ? `${hours} hour${hours === 1 ? "" : "s"}` : "", minutes ? `${minutes} minutes` : ""]
          .filter(Boolean)
          .join(" "),
      });
    }
    const statusLabel = row.status.replace("_", " ");
    fields.push({
      label: "Status",
      value: statusLabel.charAt(0).toUpperCase() + statusLabel.slice(1),
    });
    if (row.meeting_method?.label) {
      fields.push({ label: "How you meet", value: row.meeting_method.label });
    }
    if (row.meeting_method?.details) {
      fields.push({ label: "Meeting details", value: row.meeting_method.details });
    }
    if (row.notes) fields.push({ label: "Notes", value: row.notes });

    entries.push({
      at: row.created_at,
      item: {
        id: `booking-${row.id}`,
        href: "/calendar",
        label: `New booking: ${row.title}`,
        detail: start
          ? `Starts ${notificationTime(start, timeZone)}.`
          : row.booking_date
            ? `Booked for ${bookingDay(row.booking_date)}.`
            : "Booked with no time set.",
        fields,
        kind: "decision",
        source: "Bookings",
        time: notificationTime(row.created_at, timeZone),
        unread: true,
      },
    });
  }

  return feed(entries);
}

/**
 * The real notifications an admin can act on: clients waiting for review and
 * open system issues. Support tickets and unreviewed auto-activations stay in
 * the bell count only, because neither has a row this feed can name here.
 */
export async function getAdminNotificationFeed(supabase: SupabaseClient): Promise<NotificationItem[]> {
  const [clients, events] = await Promise.all([
    readOrNull<Array<{ id: string; business_name: string; created_at: string }>>(
      "notification feed read failed",
      () =>
        supabase
          .from("tenants")
          .select("id, business_name, created_at")
          .eq("status", "ready_for_review")
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(PER_SOURCE),
    ),
    // Praxis admin staff screen: open system issues across every business. RLS
    // admits only a praxis_admin to health_events, so a client reads nothing.
    readOrNull<Array<{ id: string; code: string; message: string; last_seen_at: string }>>(
      "notification feed read failed",
      () =>
        supabase
          .from("health_events")
          .select("id, code, message, last_seen_at")
          .is("resolved_at", null)
          .order("last_seen_at", { ascending: false })
          .limit(PER_SOURCE),
    ),
  ]);

  const entries: WithTime[] = [];

  for (const row of clients?.data ?? []) {
    entries.push({
      at: row.created_at,
      item: {
        id: `client-${row.id}`,
        href: `/admin/clients/${row.id}`,
        label: `Client ready for review: ${row.business_name}`,
        detail: "Submitted and waiting for an admin decision.",
        kind: "decision",
        source: "Clients",
        time: notificationTime(row.created_at),
        unread: true,
      },
    });
  }

  for (const row of events?.data ?? []) {
    entries.push({
      at: row.last_seen_at,
      item: {
        id: `event-${row.id}`,
        href: "/admin/system",
        label: `System issue: ${row.code}`,
        detail: row.message,
        kind: "notice",
        source: "System",
        time: notificationTime(row.last_seen_at),
        unread: true,
      },
    });
  }

  return feed(entries);
}
