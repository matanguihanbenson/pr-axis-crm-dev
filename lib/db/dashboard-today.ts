import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone } from "@/lib/booking";
import { featureKey } from "@/lib/modules";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { daysLateWords } from "@/lib/money-words";
import { formatDate } from "@/lib/utils/format";
import { visitCalendarHref } from "@/lib/visits-words";
import { dashboardWindow } from "./dashboard";
import { getMoneyAtAGlance } from "./money";
import { query, type Result } from "./result";

/**
 * The top of the dashboard answers "what needs me today". Every block carries
 * only this tenant's real rows: the signed-in owner's open tasks due today, an
 * overdue invoice total and its two oldest rows, today's visits and the next
 * few upcoming visits, open deals that are past due or quiet for 7 days, and
 * contacts still waiting for a reply.
 */
export type TodayItem = {
  id: string;
  href: string;
  title: string;
  detail: string;
  action: string;
};

export type TodayBlock = {
  count: number;
  items: TodayItem[];
};

export type TodayTaskCount = {
  count: number;
};

export type OverdueBlock = {
  count: number;
  oldestDaysLate: number | null;
  totalCents: number;
  items: TodayItem[];
};

export type VisitsBlock = {
  todayCount: number;
  today: TodayItem[];
  upcomingCount: number;
  upcoming: TodayItem[];
};

export type NeedsYouSnapshot = {
  tasks: Result<TodayTaskCount>;
  overdue: Result<OverdueBlock>;
  visits: Result<VisitsBlock>;
  deals: Result<TodayBlock>;
  replies: Result<TodayBlock>;
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function joinedName(value: Joined<{ name: string }>): string {
  return one(value)?.name ?? "";
}

const QUIET_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "Waiting 2 days" for a reply, from the last thing the customer did. */
export function waitedWords(since: string | null | undefined, now: Date): string {
  if (!since) return "Waiting";
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(since).getTime()) / 60_000));
  if (minutes < 60) {
    return minutes <= 1 ? "Waiting 1 minute" : `Waiting ${minutes} minutes`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "Waiting 1 hour" : `Waiting ${hours} hours`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Waiting 1 day" : `Waiting ${days} days`;
}

type AppointmentRow = {
  id: string;
  starts_at: string;
  title: string;
  status: string;
  contact_id: string;
  contacts: Joined<{ name: string }>;
  service: Joined<{ name: string }>;
};

type DealRow = {
  id: string;
  title: string;
  action_due: string | null;
  next_action: string | null;
  updated_at: string;
};

type ReplyRow = {
  id: string;
  name: string;
  last_activity_at: string | null;
};

function timeWords(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function dayWords(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function visitHref(
  row: Pick<AppointmentRow, "id" | "starts_at">,
  timeZone: string,
  bookingDetailsAvailable: boolean,
): string {
  return bookingDetailsAvailable
    ? `/booking/details/${row.id}`
    : visitCalendarHref(row.starts_at, row.id, timeZone);
}

function visitItem(
  row: AppointmentRow,
  timeZone: string,
  bookingDetailsAvailable: boolean,
  includeDay: boolean,
): TodayItem {
  const service = joinedName(row.service) || row.title || "Visit";
  const contact = joinedName(row.contacts) || "Customer";
  const when = includeDay
    ? `${dayWords(row.starts_at, timeZone)} · ${timeWords(row.starts_at, timeZone)}`
    : timeWords(row.starts_at, timeZone);
  return {
    id: row.id,
    href: visitHref(row, timeZone, bookingDetailsAvailable),
    title: contact,
    detail: `${when} · ${service}`,
    action: "Open",
  };
}

export async function getNeedsYouToday(
  supabase: SupabaseClient,
  tenantId: string,
  enabledModuleIds: readonly string[],
  enabledFeatureKeys: readonly string[],
  timeZone: string,
  now = new Date(),
  currency: string | null = null,
  userId: string | null = null,
): Promise<NeedsYouSnapshot> {
  const invoicesOn = enabledFeatureKeys.includes(featureKey("core_crm", "quotes"));
  const calendarOn = enabledFeatureKeys.includes(featureKey("appointment", "calendar"));
  const tasksOn =
    enabledModuleIds.includes("core_crm") &&
    enabledFeatureKeys.includes(featureKey("core_crm", "tasks"));
  const pipelineOn =
    enabledFeatureKeys.includes(featureKey("core_crm", "pipeline")) &&
    enabledModuleIds.includes("core_crm");
  const messagesOn =
    enabledFeatureKeys.includes(featureKey("instant_reply", "messages")) &&
    enabledModuleIds.includes("instant_reply");
  const bookingDetailsAvailable = enabledModuleIds.includes("booking_page");
  const { dayStart, dayEnd } = dashboardWindow(now, timeZone);
  const today = dateInZone(now, timeZone);
  const quietBefore = new Date(now.getTime() - QUIET_DAYS * DAY_MS);

  const tasks: Result<TodayTaskCount> =
    !tasksOn || !userId
      ? { ok: true, data: { count: 0 } }
      : await query<TodayTaskCount>(async () => {
          const { count, error } = await supabase
            .from("tasks")
            .select("id", { count: "exact", head: true })
            .eq("tenant_id", tenantId)
            .eq("status", "open")
            .eq("owner", userId)
            .eq("due_date", today);
          return { data: error ? null : { count: count ?? 0 }, error };
        });

  const overdue: Result<OverdueBlock> = !invoicesOn
    ? { ok: true, data: { count: 0, oldestDaysLate: null, totalCents: 0, items: [] } }
    : await (async () => {
        const result = await getMoneyAtAGlance(supabase, tenantId, today);
        if (!result.ok) return result;
        const data = result.data;
        const lateRows = data.rows.filter((row) => row.daysLate > 0);
        const oldestDaysLate = lateRows.reduce<number | null>(
          (oldest, row) => (oldest === null || row.daysLate > oldest ? row.daysLate : oldest),
          null,
        );
        return {
          ok: true as const,
          data: {
            count: data.pastDueCount,
            oldestDaysLate,
            totalCents: data.pastDueCents,
            items: lateRows
              .slice(0, 2)
              .map((row) => ({
                id: row.id,
                href: row.href,
                title: row.customerName ?? "No customer",
                detail: `${invoiceMoneyWords(row.owedCents, currency)} · ${daysLateWords(row.daysLate)}`,
                action: "Open",
              })),
          },
        };
      })();

  const visits: Result<VisitsBlock> = !calendarOn
    ? { ok: true, data: { todayCount: 0, today: [], upcomingCount: 0, upcoming: [] } }
    : await query<VisitsBlock>(async () => {
        const [todayResult, upcomingResult] = await Promise.all([
          supabase
            .from("appointments")
            .select(
              "id, starts_at, title, status, contact_id, contacts(name), service:services(name)",
              { count: "exact" },
            )
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .neq("status", "cancelled")
            .eq("is_test", false)
            .gte("starts_at", dayStart.toISOString())
            .lt("starts_at", dayEnd.toISOString())
            .order("starts_at", { ascending: true })
            .order("id", { ascending: true })
            .limit(3),
          supabase
            .from("appointments")
            .select(
              "id, starts_at, title, status, contact_id, contacts(name), service:services(name)",
              { count: "exact" },
            )
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
            .neq("status", "cancelled")
            .eq("is_test", false)
            .gte("starts_at", dayEnd.toISOString())
            .in("status", ["booked", "confirmed"])
            .order("starts_at", { ascending: true })
            .order("id", { ascending: true })
            .limit(3),
        ]);
        const error = todayResult.error ?? upcomingResult.error;
        if (error) return { data: null, error };
        const todayRows = (todayResult.data ?? []) as AppointmentRow[];
        const upcomingRows = (upcomingResult.data ?? []) as AppointmentRow[];
        return {
          data: {
            todayCount: todayResult.count ?? todayRows.length,
            today: todayRows
              .slice(0, 3)
              .map((row) => visitItem(row, timeZone, bookingDetailsAvailable, false)),
            upcomingCount: upcomingResult.count ?? upcomingRows.length,
            upcoming: upcomingRows
              .slice(0, 3)
              .map((row) => visitItem(row, timeZone, bookingDetailsAvailable, true)),
          },
          error: null,
        };
      });

  const deals: Result<TodayBlock> = !pipelineOn
    ? { ok: true, data: { count: 0, items: [] } }
    : await query<TodayBlock>(async () => {
        const { data, count, error } = await supabase
          .from("opportunities")
          .select(
            "id, title, action_due, next_action, updated_at, contact:contacts!inner(deleted_at), pipeline:pipelines!inner(archived_at)",
            { count: "exact" },
          )
          .eq("tenant_id", tenantId)
          .is("closed_at", null)
          .is("archived_at", null)
          .is("deleted_at", null)
          .is("contact.deleted_at", null)
          .is("pipeline.archived_at", null)
          .or(`action_due.lt.${today},updated_at.lt.${quietBefore.toISOString()}`)
          .order("action_due", { ascending: true, nullsFirst: false })
          .order("updated_at", { ascending: true })
          .order("id", { ascending: true })
          .limit(3);
        if (error) return { data: null, error };
        const rows = (data ?? []) as DealRow[];
        return {
          data: {
            count: count ?? rows.length,
            items: rows.slice(0, 3).map((row) => {
              const overdue = row.action_due !== null && row.action_due < today;
              return {
                id: row.id,
                href: `/pipeline/${row.id}`,
                title: row.title,
                detail: overdue
                  ? `${row.next_action ?? "Next action"} · due ${formatDate(row.action_due, "UTC")}`
                  : `No activity for ${QUIET_DAYS} days · last updated ${formatDate(row.updated_at, timeZone)}`,
                action: "Open",
              };
            }),
          },
          error: null,
        };
      });

  const replies: Result<TodayBlock> = !messagesOn
    ? { ok: true, data: { count: 0, items: [] } }
    : await query<TodayBlock>(async () => {
        const { data, count, error } = await supabase
          .from("contacts")
          .select("id, name, last_activity_at, messages!inner(id)", { count: "exact" })
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .is("archived_at", null)
          .eq("replied", false)
          .order("last_activity_at", { ascending: true, nullsFirst: true })
          .order("id", { ascending: true })
          .limit(3);
        if (error) return { data: null, error };
        const rows = (data ?? []) as ReplyRow[];
        return {
          data: {
            count: count ?? rows.length,
            items: rows.slice(0, 3).map((row) => ({
              id: row.id,
              href: `/messages?c=${row.id}`,
              title: row.name,
              detail: waitedWords(row.last_activity_at, now),
              action: "Reply",
            })),
          },
          error: null,
        };
      });

  return { tasks, overdue, visits, deals, replies };
}
