import type { CalendarMarker } from "@/lib/calendar-markers";
import type { Appointment } from "@/lib/db/types";
import { appointmentDayKey, upcomingAppointments } from "@/features/appointment/schedule";
import { isDayKey, isMonthKey, shiftMonth } from "@/lib/utils/calendar-week";

export const CALENDAR_MONTH_MIN = "2000-01";
export const CALENDAR_MONTH_MAX = "2100-12";
export const CALENDAR_MONTH_CACHE_LIMIT = 5;
export const CALENDAR_MONTH_EVENT = "pr-axis:calendar-month";

export const CALENDAR_MONTH_COPY = {
  invalid: "Choose a real month and try again.",
  failed: "The calendar month could not load. Try again.",
} as const;

export type CalendarMonthData = {
  month: string;
  appointments: Appointment[];
  names: Record<string, string>;
  upcoming: Appointment[];
  markers?: CalendarMarker[];
};

export type CalendarMonthRead =
  | { ok: true; data: CalendarMonthData }
  | { ok: false; error: string };

export function isCalendarMonth(value: unknown): value is string {
  return (
    typeof value === "string" &&
    isMonthKey(value) &&
    value >= CALENDAR_MONTH_MIN &&
    value <= CALENDAR_MONTH_MAX
  );
}

export function isPlainClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function calendarMonthHref(
  month: string,
  options: { day?: string | null; edit?: string | null } = {},
): string {
  const params = new URLSearchParams({ view: "month", month });
  if (options.day && isDayKey(options.day) && options.day.startsWith(`${month}-`)) {
    params.set("day", options.day);
  }
  if (options.edit) params.set("edit", options.edit);
  return `/calendar?${params.toString()}`;
}

export function readCalendarMonthUrl(url: string): { month: string; day: string | null } | null {
  try {
    const parsed = new URL(url, "http://pr-axis.local");
    if (parsed.searchParams.get("view") !== "month") return null;
    const month = parsed.searchParams.get("month");
    if (!isCalendarMonth(month)) return null;
    const day = parsed.searchParams.get("day");
    return {
      month,
      day: day && isDayKey(day) && day.startsWith(`${month}-`) ? day : null,
    };
  } catch {
    return null;
  }
}

export function createCalendarMonthCache(limit = CALENDAR_MONTH_CACHE_LIMIT) {
  const entries = new Map<string, CalendarMonthData>();

  function get(month: string) {
    const found = entries.get(month);
    if (!found) return undefined;
    entries.delete(month);
    entries.set(month, found);
    return found;
  }

  function set(data: CalendarMonthData) {
    entries.delete(data.month);
    entries.set(data.month, data);
    while (entries.size > limit) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
    return data;
  }

  function has(month: string) {
    return entries.has(month);
  }

  function values() {
    return [...entries.values()];
  }

  return {
    get,
    set,
    has,
    values,
    get size() {
      return entries.size;
    },
  };
}

function orderAppointments(items: Appointment[]) {
  return items.toSorted((left, right) =>
    (left.starts_at ?? left.booking_date ?? "").localeCompare(
      right.starts_at ?? right.booking_date ?? "",
    ),
  );
}

export type CalendarMonthLoader = ReturnType<typeof createCalendarMonthLoader>;

export function createCalendarMonthLoader(
  fetchMonth: (month: string) => Promise<CalendarMonthRead>,
  limit = CALENDAR_MONTH_CACHE_LIMIT,
) {
  const cache = createCalendarMonthCache(limit);
  const inflight = new Map<string, Promise<CalendarMonthRead>>();

  function seed(data: CalendarMonthData) {
    if (isCalendarMonth(data.month)) cache.set(data);
  }

  function cached(month: string) {
    if (!isCalendarMonth(month)) return undefined;
    return cache.get(month);
  }

  function load(month: string, options: { refresh?: boolean } = {}): Promise<CalendarMonthRead> {
    if (!isCalendarMonth(month)) {
      return Promise.resolve({ ok: false, error: CALENDAR_MONTH_COPY.invalid });
    }
    if (!options.refresh) {
      const found = cache.get(month);
      if (found) return Promise.resolve({ ok: true, data: found });
      const pending = inflight.get(month);
      if (pending) return pending;
    }

    const request = Promise.resolve()
      .then(() => fetchMonth(month))
      .then((result): CalendarMonthRead => {
        if (result.ok) cache.set(result.data);
        return result;
      })
      .catch((): CalendarMonthRead => ({ ok: false, error: CALENDAR_MONTH_COPY.failed }))
      .finally(() => {
        inflight.delete(month);
      });
    inflight.set(month, request);
    return request;
  }

  function prefetch(month: string) {
    if (!isCalendarMonth(month) || cache.has(month) || inflight.has(month)) return;
    void load(month);
  }

  function applySaved({
    appointments,
    contact,
    today,
  }: {
    appointments: Appointment[];
    contact?: { id: string; name: string } | null;
    today?: string;
  }) {
    if (appointments.length === 0) return;
    const savedIds = new Set(appointments.map((item) => item.id));

    for (const payload of cache.values()) {
      const names = contact
        ? { ...payload.names, [contact.id]: contact.name }
        : payload.names;
      const kept = payload.appointments.filter((item) => !savedIds.has(item.id));
      const added = appointments.filter(
        (item) => appointmentDayKey(item)?.slice(0, 7) === payload.month,
      );
      const appointmentsNext = orderAppointments([...kept, ...added]);

      let upcomingNext = payload.upcoming.filter((item) => !savedIds.has(item.id));
      if (today) {
        const pool = new Set([payload.month, shiftMonth(payload.month, 1)]);
        for (const item of appointments) {
          const itemMonth = appointmentDayKey(item)?.slice(0, 7);
          if (itemMonth && pool.has(itemMonth) && !upcomingNext.some((row) => row.id === item.id)) {
            upcomingNext.push(item);
          }
        }
        upcomingNext = upcomingAppointments(upcomingNext, today, 5);
      }

      cache.set({ ...payload, names, appointments: appointmentsNext, upcoming: upcomingNext });
    }
  }

  return { seed, cached, load, prefetch, applySaved };
}
