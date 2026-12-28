import { businessDayStartIso, monthBounds, nextBusinessDay } from "@/lib/money-month";
import { hourValueWords } from "@/lib/report-time-clients";

/** The one page the owner keeps or sends to an accountant: one month, plain lines. */
export const MONTH_PAGE = {
  title: "Your month on one page",
  description: "One A4 page with the month's money, hours and top clients. Keep it or send it on.",
  monthLabel: "Month",
  download: "Download the page",
  failed: "The page could not be made.",
  invoiced: "Money invoiced",
  received: "Money received",
  refunded: "Money refunded",
  owed: "Still owed",
  expenses: "Expenses",
  kept: "What you kept",
  hours: "Hours tracked",
  timeValue: "Time value",
  tax: "Set aside for tax",
  clients: "Top clients by money received",
  noClients: "No money came in this month.",
  noName: "No client",
} as const;

export const MONTH_PAGE_MONTHS = 12;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export type MonthPageMonth = {
  /** YYYY-MM, the value the route reads. */
  key: string;
  /** The month in plain words, such as "December 2026". */
  label: string;
  from: string;
  to: string;
};

/** This month and the eleven before it, newest first, for the picker. */
export function monthPageMonths(today: string): MonthPageMonth[] {
  const parts = today.split("-").map((part) => Number(part));
  const year = parts[0] ?? 0;
  const month = parts[1] ?? 0;
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return [];
  return Array.from({ length: MONTH_PAGE_MONTHS }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - index, 1));
    const key = `${String(date.getUTCFullYear()).padStart(4, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    const bounds = monthBounds(`${key}-01`);
    return {
      key,
      label: `${MONTH_NAMES[date.getUTCMonth()] ?? ""} ${date.getUTCFullYear()}`.trim(),
      from: bounds.monthStart,
      to: bounds.monthEnd,
    };
  });
}

export function parseMonthPageMonth(value: string | null | undefined, today: string): MonthPageMonth {
  const months = monthPageMonths(today);
  const found = months.find((month) => month.key === value);
  return found ?? months[0] ?? { key: today.slice(0, 7), label: today.slice(0, 7), from: today, to: today };
}

/** The two instants a timestamp column must sit between for this business month. */
export function monthPageInstants(
  month: MonthPageMonth,
  timeZone: string,
): { startIso: string; endIso: string } {
  return {
    startIso: businessDayStartIso(month.from, timeZone),
    endIso: businessDayStartIso(nextBusinessDay(month.to), timeZone),
  };
}

export type MonthPageClient = { name: string; cents: number };

export type MonthPageFacts = {
  businessName: string;
  monthLabel: string;
  currency: string | null;
  invoicedCents: number;
  receivedCents: number;
  /** Money that came back in this month, on its refund day. */
  refundedCents: number;
  owedCents: number;
  expensesCents: number;
  minutes: number;
  timeValueCents: number;
  /** Null when the business has no tax share set. */
  taxPercent: number | null;
  taxCents: number | null;
  clients: MonthPageClient[];
  madeOn: string;
};

export function monthPageMoney(cents: number | null | undefined, currency: string | null): string {
  const amount = Number.isFinite(Number(cents)) ? Math.max(0, Math.round(Number(cents))) : 0;
  return hourValueWords(amount, currency);
}

/** Tracked time in plain words, such as "12.5 hours" or "1 hour". */
export function monthPageHoursWords(minutes: number | null | undefined): string {
  const safe = Number.isFinite(Number(minutes)) ? Math.max(0, Math.round(Number(minutes))) : 0;
  const hours = Math.round((safe / 60) * 10) / 10;
  if (hours === 0) return "0 hours";
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

/** A minus amount is money the month spent past what came in. */
function signedMoney(cents: number, currency: string | null): string {
  const safe = Math.round(cents);
  return safe < 0 ? `-${monthPageMoney(-safe, currency)}` : monthPageMoney(safe, currency);
}

export function monthPageTaxCents(receivedCents: number, percent: number | null): number | null {
  if (percent === null) return null;
  return Math.round((Math.max(0, receivedCents) * percent) / 100);
}

/** The lines of the page, in the order it prints them. */
export function monthPageLines(facts: MonthPageFacts): Array<{ label: string; value: string }> {
  const lines: Array<{ label: string; value: string }> = [
    { label: MONTH_PAGE.invoiced, value: monthPageMoney(facts.invoicedCents, facts.currency) },
    { label: MONTH_PAGE.received, value: monthPageMoney(facts.receivedCents, facts.currency) },
    ...(facts.refundedCents > 0
      ? [{ label: MONTH_PAGE.refunded, value: monthPageMoney(facts.refundedCents, facts.currency) }]
      : []),
    { label: MONTH_PAGE.owed, value: monthPageMoney(facts.owedCents, facts.currency) },
    { label: MONTH_PAGE.expenses, value: monthPageMoney(facts.expensesCents, facts.currency) },
    ...(facts.receivedCents > 0 || facts.expensesCents > 0
      ? [
          {
            label: MONTH_PAGE.kept,
            value: signedMoney(facts.receivedCents - facts.expensesCents, facts.currency),
          },
        ]
      : []),
    { label: MONTH_PAGE.hours, value: monthPageHoursWords(facts.minutes) },
    { label: MONTH_PAGE.timeValue, value: monthPageMoney(facts.timeValueCents, facts.currency) },
  ];
  if (facts.taxPercent !== null) {
    lines.push({
      label: `${MONTH_PAGE.tax} at ${facts.taxPercent}%`,
      value: monthPageMoney(facts.taxCents, facts.currency),
    });
  }
  return lines;
}

export function monthPageFilename(businessName: string, monthKey: string): string {
  const name = businessName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${name || "business"}-${monthKey}.pdf`;
}
