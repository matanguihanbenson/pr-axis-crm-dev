import { daysLateWords } from "@/lib/money-words";
import { handMarkedPaidAt, invoicePaidCents } from "@/lib/money-paid";
import { projectMoneyTotals, type ProjectInvoiceMoneyRow } from "@/lib/projects";
import { formatDate } from "@/lib/utils/format";

export const MONEY_THIS_MONTH = {
  title: "Money this month",
  description: "Invoiced and paid this month, and what is still owed today.",
  invoiced: "Invoiced",
  paid: "Paid",
  stillOwed: "Still owed",
  invoices: "Invoices",
  noInvoices: "No invoices yet.",
  openInvoices: "Open invoices",
  nextUnpaid: "Next unpaid invoices",
  nothingUnpaid: "Nothing is unpaid right now.",
  monthsLabel: "Paid in the last six months",
  noCustomer: "No customer",
  infoTitle: "Money this month",
  infoBody:
    "Invoiced adds the sent and paid invoices issued this month. Paid adds the payments you recorded, so a part payment counts once, and an invoice you marked paid by hand adds its full total on the day you marked it. Still owed is what sent invoices still have a balance today. Draft and void invoices are not invoiced money. Months and late days use your business time zone.",
} as const;

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export type MoneyMonthBar = {
  key: string;
  label: string;
  paidCents: number;
};

export type MoneyMonthInvoice = {
  state: "draft" | "sent" | "paid" | "void";
  issueDate: string;
  totalCents: number;
  paidCents: number;
  paidByPayments: boolean;
  paidAt: string | null;
  currency: string | null;
};

export type MoneyMonthPayment = {
  amountCents: number;
  paidOn: string;
};

export type MoneyMonthTotals = {
  invoicedCents: number;
  paidCents: number;
  months: MoneyMonthBar[];
};

type MonthParts = { year: number; month: number };

function monthParts(today: string): MonthParts {
  const parts = today.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    const now = new Date();
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
  }
  return { year, month };
}

function monthKey(year: number, month: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

/** The first and last calendar day of the month that holds today. */
export function monthBounds(today: string): { monthStart: string; monthEnd: string } {
  const { year, month } = monthParts(today);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = monthKey(year, month);
  return {
    monthStart: `${prefix}-01`,
    monthEnd: `${prefix}-${String(lastDay).padStart(2, "0")}`,
  };
}

/** The last six calendar months, oldest first, each with its first three letters. */
export function monthsFor(today: string): Array<{ key: string; label: string; startDate: string }> {
  const { year, month } = monthParts(today);
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - (5 - index), 1));
    const key = monthKey(date.getUTCFullYear(), date.getUTCMonth() + 1);
    return {
      key,
      label: SHORT_MONTHS[date.getUTCMonth()] ?? "Jan",
      startDate: `${key}-01`,
    };
  });
}

function dayMonthWords(value: string): string {
  const parsed = Date.parse(`${value}T12:00:00.000Z`);
  if (!Number.isFinite(parsed)) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(parsed));
}

/** Plain "due 30 Dec" words for a day, with no late or today words. */
export function dashboardDueDayWords(dueDate: string): string {
  return `due ${dayMonthWords(dueDate)}`;
}

/** Plain words for an unpaid invoice due day, counted on the business calendar date. */
export function dashboardDueWords(today: string, dueDate: string): string {
  const todayMs = Date.parse(`${today}T00:00:00.000Z`);
  const dueMs = Date.parse(`${dueDate}T00:00:00.000Z`);
  if (!Number.isFinite(todayMs) || !Number.isFinite(dueMs)) return `due ${dueDate}`;
  const days = Math.round((dueMs - todayMs) / 86_400_000);
  if (days < 0) return daysLateWords(-days);
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  return dashboardDueDayWords(dueDate);
}

/**
 * The due line on the card: the due day and the plain late words. A date more
 * than one day ahead already shows its day, as in "due 30 Dec".
 */
export function dashboardDueLineWords(today: string, dueDate: string): string {
  const words = dashboardDueWords(today, dueDate);
  const relative =
    words === "due today" || words === "due tomorrow" || words.endsWith(" late");
  return relative ? `Due ${formatDate(dueDate, "UTC")} · ${words}` : words;
}

/**
 * Invoiced follows the project money rule: sent and paid invoices count their
 * total, and draft or void invoices count nothing. Paid follows the one rule in
 * lib/money-paid.ts, each amount in its own paid_on month or, for a hand-marked
 * invoice, its paid_at month. Still owed comes from the existing money summary.
 */
export function moneyMonthTotals({
  today,
  invoices,
  payments,
}: {
  today: string;
  invoices: ReadonlyArray<MoneyMonthInvoice>;
  payments: ReadonlyArray<MoneyMonthPayment>;
}): MoneyMonthTotals {
  const { monthStart, monthEnd } = monthBounds(today);
  const monthRows: ProjectInvoiceMoneyRow[] = invoices
    .filter((invoice) => invoice.issueDate >= monthStart && invoice.issueDate <= monthEnd)
    .map((invoice) => ({
      state: invoice.state,
      totalCents: invoice.totalCents,
      paidCents: invoice.paidCents,
      owedCents:
        invoice.state === "sent" ? Math.max(invoice.totalCents - invoice.paidCents, 0) : 0,
      currency: invoice.currency ?? "",
      paidByPayments: invoice.paidByPayments,
    }));
  const invoicedCents = projectMoneyTotals(monthRows).totalInvoicedCents;

  const months: MoneyMonthBar[] = monthsFor(today).map(({ key, label }) => ({
    key,
    label,
    paidCents: 0,
  }));
  const barByMonth = new Map(months.map((month) => [month.key, month]));
  const currentKey = today.slice(0, 7);
  let paidCents = 0;

  for (const payment of payments) {
    if (!payment.paidOn || payment.paidOn > today) continue;
    const key = payment.paidOn.slice(0, 7);
    const bar = barByMonth.get(key);
    if (!bar) continue;
    const amount = Math.max(0, Math.round(payment.amountCents));
    bar.paidCents += amount;
    if (key === currentKey) paidCents += amount;
  }

  // An invoice marked paid by hand has no payment row, so it adds its total in
  // the month the owner marked it paid.
  for (const invoice of invoices) {
    const paidOn = handMarkedPaidAt({
      state: invoice.state,
      paidByPayments: invoice.paidByPayments,
      totalCents: invoice.totalCents,
      paidCents: invoice.paidCents,
      paidAt: invoice.paidAt,
    });
    if (!paidOn || paidOn > today) continue;
    const key = paidOn.slice(0, 7);
    const bar = barByMonth.get(key);
    if (!bar) continue;
    // Only the jump to full counts here: a recorded part payment already added
    // its own amount in its own month above.
    const full = invoicePaidCents({
      state: invoice.state,
      totalCents: invoice.totalCents,
      paidCents: invoice.paidCents,
    });
    const amount = Math.max(0, full - Math.min(invoice.paidCents, full));
    bar.paidCents += amount;
    if (key === currentKey) paidCents += amount;
  }

  return { invoicedCents, paidCents, months };
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A database timestamp, read as the business's own calendar day. An invoice
 * marked paid at 23:00 in Manila is paid that Manila day, not the next UTC one.
 * A value that is already a plain day is returned unchanged.
 */
export function businessDayIn(
  value: string | null | undefined,
  timeZone: string,
): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  if (DAY_KEY.test(text)) return text;
  const instant = new Date(text);
  if (Number.isNaN(instant.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** The plain day after an ISO day. */
export function nextBusinessDay(day: string): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return day;
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** The offset of one time zone at one instant, in milliseconds. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const pick = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  const asUtc = Date.UTC(
    pick("year"),
    pick("month") - 1,
    pick("day"),
    pick("hour"),
    pick("minute"),
    pick("second"),
  );
  return asUtc - instant.getTime();
}

/**
 * The exact UTC instant where a business day starts. A query on a timestamp
 * column uses this, so a row saved after midnight in the business's own zone
 * is inside the day it belongs to.
 */
export function businessDayStartIso(day: string, timeZone: string): string {
  const guess = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(guess.getTime())) return `${day}T00:00:00.000Z`;
  const first = guess.getTime() - zoneOffsetMs(guess, timeZone);
  const second = guess.getTime() - zoneOffsetMs(new Date(first), timeZone);
  return new Date(second).toISOString();
}
