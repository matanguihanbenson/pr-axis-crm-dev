import { formatMoney } from "@/lib/utils/money";

/** One month of money at a glance: what came in, what went back, what went out. */
export const MONEY_CALENDAR = {
  title: "Money calendar",
  description: "Every day your money moved: money in, refunds and spending.",
  previous: "Previous month",
  next: "Next month",
  thisMonth: "This month",
  empty: "No money moved this month.",
  emptyDay: "No money moved on this day.",
  marks: { in: "In", back: "Back", out: "Out" },
  panel: {
    close: "Close",
    in: "Money in",
    back: "Refunded",
    out: "Spent",
    invoice: "Invoice",
    category: "Category",
    client: "Client",
  },
  lines: {
    in: (words: string) => `${words} came in`,
    back: (words: string) => `${words} went back`,
    out: (words: string) => `${words} went out`,
  },
  noMoney: "Your role does not show money, so the money calendar stays hidden.",
} as const;

export type CalendarEventKind = "in" | "back" | "out";

export type MoneyCalendarEvent = {
  id: string;
  kind: CalendarEventKind;
  /** The business day, YYYY-MM-DD. */
  day: string;
  currency: string;
  cents: number;
  clientName: string | null;
  /** The invoice number for money in, or the category for spending. */
  detail: string | null;
};

export type CalendarCell = {
  day: string;
  dayOfMonth: number;
  events: MoneyCalendarEvent[];
  /** True when the day holds any money at all. */
  isMarked: boolean;
  totalsWords: string[];
};

export type MoneyCalendarMonth = { from: string; to: string; label: string; key: string };

export type MoneyCalendarTotals = {
  currency: string;
  inCents: number;
  backCents: number;
  outCents: number;
  lines: string[];
};

function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  const end = Date.parse(`${to}T00:00:00.000Z`);
  let at = Date.parse(`${from}T00:00:00.000Z`);
  if (!Number.isFinite(at) || !Number.isFinite(end)) return days;
  while (at <= end && days.length < 32) {
    days.push(new Date(at).toISOString().slice(0, 10));
    at += 86_400_000;
  }
  return days;
}

/** "₱20,000.00" or "-₱8,000.00" for a day whose money went back or out. */
export function calendarDayTotalWords(
  events: ReadonlyArray<MoneyCalendarEvent>,
  currency: string,
): string | null {
  if (events.length === 0) return null;
  const net = events.reduce(
    (sum, event) =>
      event.currency !== currency
        ? sum
        : sum + (event.kind === "in" ? event.cents : -event.cents),
    0,
  );
  if (net === 0) return formatMoney(0, currency);
  return net < 0 ? `-${formatMoney(-net / 100, currency)}` : formatMoney(net / 100, currency);
}

/**
 * The month as cells, Monday first, with the money of each day already on it.
 * An empty day stays an empty cell and never shows a zero.
 */
export function buildCalendarGrid(
  month: MoneyCalendarMonth,
  events: ReadonlyArray<MoneyCalendarEvent>,
  currency: string | null,
): CalendarCell[] {
  const byDay = new Map<string, MoneyCalendarEvent[]>();
  for (const event of events) {
    if (event.day < month.from || event.day > month.to) continue;
    const seen = byDay.get(event.day) ?? [];
    seen.push(event);
    byDay.set(event.day, seen);
  }
  return eachDay(month.from, month.to).map((day) => {
    const dayEvents = byDay.get(day) ?? [];
    const currencies = [currency ?? "", ...dayEvents.map((event) => event.currency)]
      .map((code) => (code ?? "").toUpperCase())
      .filter(Boolean);
    const totalsWords = [...new Set(currencies)]
      .map((code) => calendarDayTotalWords(dayEvents, code))
      .filter((words): words is string => Boolean(words));
    return {
      day,
      dayOfMonth: Number(day.slice(8, 10)),
      events: dayEvents,
      isMarked: dayEvents.length > 0,
      totalsWords,
    };
  });
}

/** Monday first, so the grid starts under the first weekday column. */
export function calendarLeadingBlanks(from: string): number {
  const at = Date.parse(`${from}T00:00:00.000Z`);
  if (!Number.isFinite(at)) return 0;
  const weekday = new Date(at).getUTCDay();
  return (weekday + 6) % 7;
}

/** Three plain lines per currency, from the same events the grid shows. */
export function calendarTotals(
  events: ReadonlyArray<MoneyCalendarEvent>,
  currency: string | null,
): MoneyCalendarTotals[] {
  const primary = (currency ?? "").trim().toUpperCase();
  const byCurrency = new Map<string, { inCents: number; backCents: number; outCents: number }>();
  for (const event of events) {
    const code = (event.currency || primary).trim().toUpperCase();
    if (!code) continue;
    const amount = Math.round(event.cents);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const seen = byCurrency.get(code) ?? { inCents: 0, backCents: 0, outCents: 0 };
    if (event.kind === "in") seen.inCents += amount;
    if (event.kind === "back") seen.backCents += amount;
    if (event.kind === "out") seen.outCents += amount;
    byCurrency.set(code, seen);
  }
  return [...byCurrency.entries()]
    .sort((left, right) => {
      if (primary) {
        if (left[0] === primary) return -1;
        if (right[0] === primary) return 1;
      }
      return left[0].localeCompare(right[0]);
    })
    .map(([code, entry]) => ({
      currency: code,
      inCents: entry.inCents,
      backCents: entry.backCents,
      outCents: entry.outCents,
      lines: [
        MONEY_CALENDAR.lines.in(formatMoney(entry.inCents / 100, code)),
        MONEY_CALENDAR.lines.back(formatMoney(entry.backCents / 100, code)),
        MONEY_CALENDAR.lines.out(formatMoney(entry.outCents / 100, code)),
      ],
    }));
}

export function shiftMonthKey(key: string, delta: number): string {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  if (!Number.isFinite(year) || !Number.isFinite(month)) return key;
  const at = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function parseCalendarMonthKey(value: string | null | undefined, today: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(text)) return text;
  return /^\d{4}-\d{2}(-\d{2})?$/.test(today) ? today.slice(0, 7) : "1970-01";
}

/** The first and last day of one month, with its plain label. */
export function calendarMonth(key: string): MoneyCalendarMonth {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  const from = `${key}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const to = `${key}-${String(lastDay).padStart(2, "0")}`;
  const label = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${from}T12:00:00.000Z`));
  return { from, to, label, key };
}

export function moneyCalendarEmpty(totals: ReadonlyArray<MoneyCalendarTotals>): boolean {
  return totals.every((row) => row.inCents === 0 && row.backCents === 0 && row.outCents === 0);
}
