import { businessHoursFrom, DAYS, type BusinessHours } from "@/lib/onboarding-fields";

/** v1 books one 30-minute appointment per slot, from the tenant's business hours. */
export const SLOT_MINUTES = 30;
export const BOOKING_DAYS = 14;
const MINUTES_AHEAD = 30;

export type BookingSlot = { start: string; label: string };
export type BookingDay = {
  date: string;
  label: string;
  weekday: string;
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

function clockLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const suffix = hours >= 12 ? "PM" : "AM";
  const shown = hours % 12 === 0 ? 12 : hours % 12;
  return `${shown}:${String(rest).padStart(2, "0")} ${suffix}`;
}

/**
 * The next two weeks of bookable days and free slots. A tenant that never set
 * business hours reads as 9 to 5, the same default the onboarding form shows.
 */
export function buildBookingDays(
  storedHours: unknown,
  timeZone: string,
  takenStarts: string[],
  now = new Date(),
): BookingDay[] {
  const hours: BusinessHours = businessHoursFrom(storedHours);
  const taken = new Set(takenStarts.map((value) => new Date(value).toISOString()));
  const earliest = now.getTime() + MINUTES_AHEAD * 60_000;
  const today = dateInZone(now, timeZone);
  const days: BookingDay[] = [];

  for (let offset = 0; offset < BOOKING_DAYS; offset += 1) {
    const date = addDays(today, offset);
    const weekdayIndex = new Date(`${date}T12:00:00Z`).getUTCDay();
    // DAYS runs Monday first, while getUTCDay runs Sunday first.
    const key = DAYS[(weekdayIndex + 6) % 7]?.key ?? "monday";
    const day = hours[key];

    const slots: BookingSlot[] = [];
    const open = minutesFromClock(day.open);
    const close = minutesFromClock(day.close);
    if (!day.closed && open !== null && close !== null && close > open) {
      for (let minute = open; minute + SLOT_MINUTES <= close; minute += SLOT_MINUTES) {
        const clock = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
        const start = zonedTimeToUtc(date, clock, timeZone);
        if (start.getTime() < earliest) continue;
        if (taken.has(start.toISOString())) continue;
        slots.push({ start: start.toISOString(), label: clockLabel(minute) });
      }
    }

    if (slots.length > 0) {
      const noon = new Date(`${date}T12:00:00Z`);
      days.push({
        date,
        label: new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
          timeZone,
        }).format(noon),
        weekday: new Intl.DateTimeFormat("en-US", {
          weekday: "short",
          timeZone,
        }).format(noon),
        slots,
      });
    }
  }

  return days;
}
