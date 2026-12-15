import type { SupabaseClient } from "@supabase/supabase-js";
import { DAYS } from "@/lib/onboarding-fields";
import { addDays, dateInZone, zonedTimeToUtc } from "@/lib/booking";
import { workMethodDisplay } from "@/lib/visit-method";
import { query, type Result } from "./result";

export type CalendarStatus = "booked" | "confirmed" | "completed" | "no_show" | "cancelled";

export type CalendarBlock = {
  id: string;
  appointmentId: string;
  contactId: string;
  name: string;
  href: string;
  status: CalendarStatus;
  method: string;
  /** A call link a person can open, or null when there is none. */
  methodLink: string | null;
  /** The place for in-person work, or null when there is none. */
  place: string | null;
  /** The person who handles the work, or null when nobody is named. */
  staffName: string | null;
  startsAt: string;
  timeRange: string;
  bookedAgo: string;
};

export type CalendarDay = {
  key: string;
  label: string;
  weekday: string;
  isToday: boolean;
  blocks: CalendarBlock[];
  freeSlots: number;
  hoursLabel: string | null;
  closed: boolean;
};

export type CalendarWeek = {
  from: string;
  to: string;
  days: CalendarDay[];
  counts: { visits: number; confirmed: number; noShow: number; cancelled: number };
  busiest: { label: string; count: number } | null;
};

export type CalendarPageData = {
  week: CalendarWeek;
  selected: CalendarDay | null;
};

export const CALENDAR_EMPTY = {
  day: "No booking on this day.",
  week: "No booking this week.",
  page: "No booking has been made yet. Share your booking page and the first one will appear here.",
  freeClosed: "Closed that day.",
} as const;

type Hours = { closed?: boolean; open?: string; close?: string };

function dayHours(businessHours: unknown, weekdayKey: string): Hours | null {
  if (!businessHours || typeof businessHours !== "object") return null;
  const day = (businessHours as Record<string, unknown>)[weekdayKey];
  if (!day || typeof day !== "object") return null;
  return day as Hours;
}

function minutesOf(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const [hour, minute] = value.split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return (hour as number) * 60 + (minute as number);
}

function clockLabel(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const suffix = hour >= 12 ? "PM" : "AM";
  const shown = hour % 12 === 0 ? 12 : hour % 12;
  return `${shown}:${String(minute).padStart(2, "0")} ${suffix}`;
}

/**
 * Free slots are the open minutes divided by the slot length, less the
 * appointments that still hold a slot. A cancelled booking holds nothing.
 */
export function freeSlots(
  hours: Hours | null,
  slotMinutes: number,
  booked: number,
): number {
  const open = minutesOf(hours?.open);
  const close = minutesOf(hours?.close);
  if (!hours || hours.closed || open === null || close === null || close <= open) return 0;
  const total = Math.floor((close - open) / Math.max(1, slotMinutes));
  return Math.max(0, total - booked);
}

export function freeSlotWords(day: CalendarDay): string {
  if (!day.hoursLabel) return day.closed ? CALENDAR_EMPTY.freeClosed : "Opening hours not set.";
  if (day.freeSlots === 1) return `1 slot left, ${day.hoursLabel}`;
  return `${day.freeSlots} slots left, ${day.hoursLabel}`;
}

export function countWeek(blocks: CalendarBlock[]) {
  return {
    visits: blocks.length,
    confirmed: blocks.filter((block) => block.status === "confirmed" || block.status === "completed").length,
    noShow: blocks.filter((block) => block.status === "no_show").length,
    cancelled: blocks.filter((block) => block.status === "cancelled").length,
  };
}

/** The busiest day is the one with the most visits; a tie keeps the earlier day. */
export function busiestOf(days: CalendarDay[]): { label: string; count: number } | null {
  let best: { label: string; count: number } | null = null;
  for (const day of days) {
    if (day.blocks.length > 0 && (!best || day.blocks.length > best.count)) {
      best = { label: day.weekday, count: day.blocks.length };
    }
  }
  return best;
}

type Row = {
  id: string;
  contact_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: CalendarStatus;
  created_at: string;
  meeting_method: unknown;
  staff_name: string | null;
};

function methodWords(value: unknown): string {
  const display = workMethodDisplay(value);
  return display.label || "Appointment";
}

function relativeBooked(createdAt: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(createdAt).getTime()) / 60_000));
  if (minutes < 60) return minutes <= 1 ? "Booked 1 minute ago" : `Booked ${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "Booked 1 hour ago" : `Booked ${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Booked 1 day ago" : `Booked ${days} days ago`;
}

function timeRange(row: Row, timeZone: string): string {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  });
  return `${format.format(new Date(row.starts_at))} to ${format.format(new Date(row.ends_at))}`;
}

/**
 * The seven-day calendar in two reads: the appointments of the window and the
 * names behind them. Counts, the busiest day and the free slots all come from
 * those rows, so no number can disagree with the grid.
 */
/** The seven day keys the calendar shows, starting at the tenant's today. */
export function weekDayKeys(now: Date, timeZone: string): string[] {
  const start = new Date(`${dateInZone(now, timeZone)}T12:00:00Z`);
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setUTCDate(day.getUTCDate() + index);
    return day.toISOString().slice(0, 10);
  });
}

export async function getCalendarWeek(
  supabase: SupabaseClient,
  tenantId: string,
  timeZone: string,
  days: string[],
  businessHours: unknown,
  slotMinutes: number,
  selectedDay: string | null,
  now = new Date(),
): Promise<Result<CalendarPageData>> {
  const first = days[0] ?? dateInZone(now, timeZone);
  const last = days[days.length - 1] ?? first;
  const windowStart = zonedTimeToUtc(first, "00:00", timeZone);
  const windowEnd = zonedTimeToUtc(addDays(last, 1), "00:00", timeZone);

  const appointments = await query<Row[]>(() =>
    supabase
      .from("appointments")
      .select("id, contact_id, title, starts_at, ends_at, status, created_at, meeting_method, staff_name")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("is_test", false)
      .gte("starts_at", windowStart.toISOString())
      .lt("starts_at", windowEnd.toISOString())
      .order("starts_at", { ascending: true }),
  );
  if (!appointments.ok) return appointments;

  const contactIds = [...new Set(appointments.data.map((row) => row.contact_id))];
  const contacts = contactIds.length
    ? await query<Array<{ id: string; name: string }>>(() =>
        supabase
          .from("contacts")
          .select("id, name")
          .eq("tenant_id", tenantId)
          .in("id", contactIds),
      )
    : { ok: true as const, data: [] as Array<{ id: string; name: string }> };
  if (!contacts.ok) return contacts;
  const names = new Map(contacts.data.map((row) => [row.id, row.name]));

  const today = dateInZone(now, timeZone);
  const built: CalendarDay[] = days.map((key) => {
    const date = new Date(`${key}T12:00:00Z`);
    const weekdayKey = DAYS[(date.getUTCDay() + 6) % 7]?.key ?? "monday";
    const weekday = DAYS.find((day) => day.key === weekdayKey)?.label ?? "";
    const hours = dayHours(businessHours, weekdayKey);
    const blocks = appointments.data
      .filter((row) => dateInZone(new Date(row.starts_at), timeZone) === key)
      .map((row) => ({
        id: row.id,
        appointmentId: row.id,
        contactId: row.contact_id,
        name: names.get(row.contact_id) ?? row.title,
        href: `/contacts/${row.contact_id}`,
        status: row.status,
        method: methodWords(row.meeting_method),
        methodLink: workMethodDisplay(row.meeting_method).link,
        place: workMethodDisplay(row.meeting_method).place,
        staffName: row.staff_name ?? null,
        startsAt: row.starts_at,
        timeRange: timeRange(row, timeZone),
        bookedAgo: relativeBooked(row.created_at, now),
      }));
    const open = minutesOf(hours?.open);
    const close = minutesOf(hours?.close);
    const hoursLabel =
      hours && !hours.closed && open !== null && close !== null && close > open
        ? `${clockLabel(open)} to ${clockLabel(close)}`
        : null;
    const held = blocks.filter((block) => block.status !== "cancelled").length;
    return {
      key,
      label: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(date),
      weekday,
      isToday: key === today,
      blocks,
      freeSlots: freeSlots(hours, slotMinutes, held),
      hoursLabel,
      closed: hours?.closed === true,
    };
  });

  const all = built.flatMap((day) => day.blocks);
  return {
    ok: true,
    data: {
      week: {
        from: days[0] ?? "",
        to: days[days.length - 1] ?? "",
        days: built,
        counts: countWeek(all),
        busiest: busiestOf(built),
      },
      selected: selectedDay ? (built.find((day) => day.key === selectedDay) ?? null) : null,
    },
  };
}
