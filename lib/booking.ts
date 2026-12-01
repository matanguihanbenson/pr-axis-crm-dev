import { businessHoursFrom, DAYS, type BusinessHours } from "@/lib/onboarding-fields";

export const BOOKING_DAYS = 14;
const MINUTES_AHEAD = 30;

export type BookingSettings = {
  slotMinutes: number;
  maxPerHour: number | null;
  maxPerDay: number | null;
  windowStart: string | null;
  windowEnd: string | null;
};

export type BookingSettingsRow = {
  booking_slot_minutes: number | null;
  booking_max_per_hour: number | null;
  booking_max_per_day: number | null;
  booking_window_start: string | null;
  booking_window_end: string | null;
};

function clockOnly(value: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})/.exec(value);
  return match ? `${match[1]}:${match[2]}` : null;
}

export function bookingSettingsFrom(row: BookingSettingsRow): BookingSettings {
  const windowStart = clockOnly(row.booking_window_start);
  const windowEnd = clockOnly(row.booking_window_end);
  return {
    slotMinutes: row.booking_slot_minutes === 60 ? 60 : 30,
    maxPerHour: row.booking_max_per_hour && row.booking_max_per_hour > 0 ? row.booking_max_per_hour : null,
    maxPerDay: row.booking_max_per_day && row.booking_max_per_day > 0 ? row.booking_max_per_day : null,
    windowStart: windowStart && windowEnd ? windowStart : null,
    windowEnd: windowStart && windowEnd ? windowEnd : null,
  };
}

export type BookingSlot = { start: string; label: string; hour: number };
export type BookingHour = {
  hour: number;
  label: string;
  remaining: number | null;
  full: boolean;
  slots: BookingSlot[];
};
export type BookingDay = {
  date: string;
  label: string;
  longLabel: string;
  weekday: string;
  remaining: number | null;
  full: boolean;
  hourRequired: boolean;
  hours: BookingHour[];
  slots: BookingSlot[];
};

function parts(date: Date, timeZone: string): Record<string, string> {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(
    formatted.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]),
  );
}

function offsetMinutes(date: Date, timeZone: string): number {
  const values = parts(date, timeZone);
  const asUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour) % 24,
    Number(values.minute),
    Number(values.second),
  );
  return (asUtc - date.getTime()) / 60_000;
}

/** A wall-clock date and time in the tenant's zone, as a real instant. */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const guess = new Date(`${date}T${time}:00Z`);
  const first = offsetMinutes(guess, timeZone);
  const adjusted = new Date(guess.getTime() - first * 60_000);
  // A DST boundary changes the offset, so the answer is checked once more.
  const second = offsetMinutes(adjusted, timeZone);
  return new Date(guess.getTime() - second * 60_000);
}

export function dateInZone(date: Date, timeZone: string): string {
  const values = parts(date, timeZone);
  return `${values.year}-${values.month}-${values.day}`;
}

export function hourInZone(date: Date, timeZone: string): number {
  return Number(parts(date, timeZone).hour) % 24;
}

function addDays(date: string, days: number): string {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

function minutesFromClock(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function clockLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const suffix = hours >= 12 ? "PM" : "AM";
  const shown = hours % 12 === 0 ? 12 : hours % 12;
  return `${shown}:${String(rest).padStart(2, "0")} ${suffix}`;
}

export function longDateLabel(date: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(new Date(`${date}T12:00:00Z`));
}

export function fullHourMessage(label: string): string {
  return `${label} has reached its limit. Please choose another hour.`;
}

export function fullDayMessage(label: string): string {
  return `${label} is fully booked. Please choose another day.`;
}

export type BookingCounts = {
  /** Live real booking starts inside the read window, as ISO instants. */
  starts: string[];
  /** Live real date-only bookings, as YYYY-MM-DD. */
  dates: string[];
};

/**
 * Every bookable day in the next two weeks with its remaining count, its
 * hours, and which slots are open. A closed day, or a day whose opening hours
 * fall entirely outside the bookable window, is left out.
 */
export function buildBookingDays(
  storedHours: unknown,
  timeZone: string,
  counts: BookingCounts,
  settings: BookingSettings,
  now = new Date(),
): BookingDay[] {
  const hours: BusinessHours = businessHoursFrom(storedHours);
  const takenStarts = new Set(counts.starts.map((value) => new Date(value).toISOString()));
  const startsByDateHour = new Map<string, number>();
  for (const value of counts.starts) {
    const instant = new Date(value);
    const key = `${dateInZone(instant, timeZone)}:${hourInZone(instant, timeZone)}`;
    startsByDateHour.set(key, (startsByDateHour.get(key) ?? 0) + 1);
  }
  const dateOnlyCounts = new Map<string, number>();
  for (const date of counts.dates) {
    dateOnlyCounts.set(date, (dateOnlyCounts.get(date) ?? 0) + 1);
  }

  const earliest = now.getTime() + MINUTES_AHEAD * 60_000;
  const today = dateInZone(now, timeZone);
  const days: BookingDay[] = [];
  const windowStart = settings.windowStart ? minutesFromClock(settings.windowStart) : null;
  const windowEnd = settings.windowEnd ? minutesFromClock(settings.windowEnd) : null;

  for (let offset = 0; offset < BOOKING_DAYS; offset += 1) {
    const date = addDays(today, offset);
    const weekdayIndex = new Date(`${date}T12:00:00Z`).getUTCDay();
    // DAYS runs Monday first, while getUTCDay runs Sunday first.
    const key = DAYS[(weekdayIndex + 6) % 7]?.key ?? "monday";
    const day = hours[key];

    const open = minutesFromClock(day.open);
    const close = minutesFromClock(day.close);
    if (day.closed || open === null || close === null || close <= open) continue;

    const startMinute = Math.max(open, windowStart ?? open);
    const endMinute = Math.min(close, windowEnd ?? close);
    if (endMinute <= startMinute) continue;

    const dayBookingCount =
      counts.starts.filter((value) => dateInZone(new Date(value), timeZone) === date).length +
      (dateOnlyCounts.get(date) ?? 0);
    const dayRemaining =
      settings.maxPerDay === null ? null : Math.max(settings.maxPerDay - dayBookingCount, 0);

    const hoursByNumber = new Map<number, BookingHour & { open: number }>();
    const slots: BookingSlot[] = [];

    for (let minute = startMinute; minute + settings.slotMinutes <= endMinute; minute += settings.slotMinutes) {
      const clock = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
      const start = zonedTimeToUtc(date, clock, timeZone);
      if (start.getTime() < earliest) continue;

      const hour = Math.floor(minute / 60);
      const hourCount = startsByDateHour.get(`${date}:${hour}`) ?? 0;
      // A limit of 1 is the per-slot rule (D-156/D-163); only a number above 1
      // is a clock-hour cap.
      const hourRemaining =
        settings.maxPerHour !== null && settings.maxPerHour > 1
          ? Math.max(settings.maxPerHour - hourCount, 0)
          : null;
      const slotTaken = settings.maxPerHour === 1 && takenStarts.has(start.toISOString());
      const full = dayRemaining === 0 || hourRemaining === 0 || slotTaken;

      let group = hoursByNumber.get(hour);
      if (!group) {
        group = {
          hour,
          label: clockLabel(hour * 60),
          remaining: hourRemaining,
          full: hourRemaining === 0,
          slots: [],
          open: 0,
        };
        hoursByNumber.set(hour, group);
      }

      const slot = { start: start.toISOString(), label: clockLabel(minute), hour };
      group.slots.push(slot);
      if (!full) {
        group.open += 1;
        slots.push(slot);
      }
    }

    if (hoursByNumber.size === 0) continue;

    const noon = new Date(`${date}T12:00:00Z`);
    days.push({
      date,
      label: new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        timeZone,
      }).format(noon),
      longLabel: longDateLabel(date, timeZone),
      weekday: new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        timeZone,
      }).format(noon),
      remaining: dayRemaining,
      full: dayRemaining === 0,
      hourRequired: settings.maxPerHour !== null,
      hours: [...hoursByNumber.values()]
        .map(({ open: openCount, ...entry }) => ({ ...entry, full: entry.full || openCount === 0 }))
        .sort((a, b) => a.hour - b.hour),
      slots,
    });
  }

  return days;
}

export function ordinal(value: number): string {
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  if (value % 10 === 1) return `${value}st`;
  if (value % 10 === 2) return `${value}nd`;
  if (value % 10 === 3) return `${value}rd`;
  return `${value}th`;
}
