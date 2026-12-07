import { DAYS } from "@/lib/onboarding-fields";

/** Short weekday headings, in the Monday-first order the rest of the app uses. */
export const WEEKDAY_LABELS: string[] = DAYS.map((day) => day.label.slice(0, 3));

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** The seven days the calendar shows, starting today. */
export function weekRange(now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { from: start.toISOString(), to: end.toISOString(), start };
}

export function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function todayKey(now = new Date()): string {
  return dateKey(now);
}

export function isMonthKey(value: string | undefined | null): value is string {
  return typeof value === "string" && MONTH_KEY.test(value);
}

export function isDayKey(value: string | undefined | null): value is string {
  return typeof value === "string" && DAY_KEY.test(value);
}

/** The month as the `?month=` param writes it. */
export function monthKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [year, index] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year ?? 1970, (index ?? 1) - 1 + delta, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

export type MonthWindow = {
  /** The first instant of the month and the last instant before the next one. */
  from: string;
  to: string;
  firstDay: string;
  lastDay: string;
  /** Monday-first weeks; the first and last weeks are padded with adjacent-month days. */
  weeks: string[][];
};

export function monthRange(month: string): MonthWindow {
  const [year, index] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year ?? 1970, (index ?? 1) - 1, 1));
  const nextFirst = new Date(Date.UTC(year ?? 1970, index ?? 1, 1));
  // getUTCDay runs Sunday first; the app's week runs Monday first.
  const lead = (first.getUTCDay() + 6) % 7;
  const firstDay = dateKey(first);
  const lastDay = dateKey(new Date(nextFirst.getTime() - DAY_MS));

  const weeks: string[][] = [];
  let cursor = first.getTime() - lead * DAY_MS;
  while (weeks.length < 6) {
    const week = Array.from({ length: 7 }, (_, offset) =>
      dateKey(new Date(cursor + offset * DAY_MS)),
    );
    weeks.push(week);
    if ((week[6] ?? "") >= lastDay) break;
    cursor += 7 * DAY_MS;
  }

  return {
    from: first.toISOString(),
    to: new Date(nextFirst.getTime() - 1).toISOString(),
    firstDay,
    lastDay,
    weeks,
  };
}
