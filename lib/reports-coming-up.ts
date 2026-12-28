import { formatMoney } from "@/lib/utils/money";
import { paymentDayWords } from "@/lib/contact-money-with";

/** The window the card reads: the next 30 days, today included. */
export const COMING_UP_DAYS = 30;

export const COMING_UP = {
  title: "Coming up",
  description: "What is expected in and what is known to go out in the next 30 days.",
  expectedIn: "expected in",
  goingOut: "going out",
  nothingIn: "Nothing expected in.",
  nothingOut: "Nothing going out.",
  empty: "Nothing is coming up in the next 30 days.",
  foreignBills: "Bills in another currency are not counted yet.",
  seeAll: "See everything coming up",
  pageTitle: "Coming up",
  pageDescription:
    "Every invoice and bill that falls in the next 30 days, on its day, and what the two sides add up to.",
  side: { in: "expected in", out: "going out" },
  moreToSpend: (amount: string, day: string) =>
    `You should have ${amount} more to spend by ${day}.`,
  short: (amount: string, day: string) => `You may be ${amount} short by ${day}.`,
  even: (day: string) => `Money in and money out should balance by ${day}.`,
} as const;

export type ComingUpItem = {
  name: string;
  cents: number;
  day: string;
  daysLate: number;
};

export type ComingUpSide = {
  cents: number;
  items: readonly ComingUpItem[];
};

export type ComingUpFacts = {
  in: ComingUpSide;
  out: ComingUpSide;
  /** The last day of the window, 30 days from today. */
  by: string;
  empty: boolean;
  leftOut: string | null;
};

/** One list line, split so the name shortens and the rest stays on the line. */
export type ComingUpRow = {
  name: string;
  amount: string;
  day: string;
  late: string | null;
};

/** "Ana Studio · ₱12,000.00 · 4 January", then " · 3 days late" when late. */
export function comingUpLine(item: ComingUpItem, currency: string | null): string {
  const head = `${item.name} · ${formatMoney(item.cents / 100, currency)} · ${paymentDayWords(item.day)}`;
  if (item.daysLate <= 0) return head;
  return `${head} · ${item.daysLate === 1 ? "1 day late" : `${item.daysLate} days late`}`;
}

function row(item: ComingUpItem, currency: string | null): ComingUpRow {
  return {
    name: item.name,
    amount: formatMoney(item.cents / 100, currency),
    day: paymentDayWords(item.day),
    late:
      item.daysLate > 0
        ? item.daysLate === 1
          ? "1 day late"
          : `${item.daysLate} days late`
        : null,
  };
}

function total(items: readonly ComingUpItem[]): number {
  return items.reduce((sum, item) => sum + item.cents, 0);
}

/**
 * The two sides of the next 30 days, the one sentence that compares them, and
 * the first four things by day. `foreignBills` is what the read left out.
 */
export function buildComingUp(input: {
  in: readonly ComingUpItem[];
  out: readonly ComingUpItem[];
  by: string;
  currency: string | null;
  foreignBills?: number;
}): { facts: ComingUpFacts; sentence: string; rows: ComingUpRow[] } {
  const byDay = (left: ComingUpItem, right: ComingUpItem) =>
    left.day.localeCompare(right.day) || left.name.localeCompare(right.name);
  const inItems = [...input.in].sort(byDay);
  const outItems = [...input.out].sort(byDay);
  const facts: ComingUpFacts = {
    in: { cents: total(inItems), items: inItems },
    out: { cents: total(outItems), items: outItems },
    by: input.by,
    empty: inItems.length === 0 && outItems.length === 0,
    leftOut: (input.foreignBills ?? 0) > 0 ? COMING_UP.foreignBills : null,
  };
  const day = paymentDayWords(input.by);
  const difference = facts.in.cents - facts.out.cents;
  const sentence =
    difference > 0
      ? COMING_UP.moreToSpend(formatMoney(difference / 100, input.currency), day)
      : difference < 0
        ? COMING_UP.short(formatMoney(-difference / 100, input.currency), day)
        : COMING_UP.even(day);
  const rows = [...inItems, ...outItems].sort(byDay).slice(0, 4).map((item) => row(item, input.currency));
  return { facts, sentence, rows };
}

/** The amount line under each side, or the plain words when that side is empty. */
export function comingUpAmounts(facts: ComingUpFacts, currency: string | null): {
  in: string;
  out: string;
} {
  return {
    in:
      facts.in.cents === 0
        ? COMING_UP.nothingIn
        : formatMoney(facts.in.cents / 100, currency),
    out:
      facts.out.cents === 0
        ? COMING_UP.nothingOut
        : formatMoney(facts.out.cents / 100, currency),
  };
}

/**
 * Sent invoices that are due inside the window. An invoice already past its
 * due day belongs to the owed report, so it never enters expected in.
 */
export function dueInvoiceItems(
  invoices: readonly { name: string; cents: number; dueDate: string; currency: string }[],
  options: { today: string; by: string; currency: string | null },
): ComingUpItem[] {
  const code = (options.currency ?? "").trim().toUpperCase();
  return invoices
    .filter((invoice) => !code || invoice.currency.trim().toUpperCase() === code)
    .filter((invoice) => invoice.cents > 0)
    .filter((invoice) => invoice.dueDate >= options.today && invoice.dueDate <= options.by)
    .map((invoice) => ({
      name: invoice.name,
      cents: invoice.cents,
      day: invoice.dueDate,
      daysLate: 0,
    }));
}

/**
 * One line per repeat, on its next copy day. A repeat counts once in a window,
 * whatever its cadence would place inside it, so a repeat id is kept once.
 */
export function repeatItems(
  repeats: readonly {
    id: string;
    name: string;
    cents: number;
    currency: string;
    nextDate: string;
  }[],
  options: { today: string; by: string; currency: string | null; seen?: Set<string> },
): ComingUpItem[] {
  const code = (options.currency ?? "").trim().toUpperCase();
  const seen = options.seen ?? new Set<string>();
  const items: ComingUpItem[] = [];
  for (const repeat of repeats) {
    if (code && repeat.currency.trim().toUpperCase() !== code) continue;
    if (repeat.cents <= 0) continue;
    if (repeat.nextDate < options.today || repeat.nextDate > options.by) continue;
    if (seen.has(repeat.id)) continue;
    seen.add(repeat.id);
    items.push({ name: repeat.name, cents: repeat.cents, day: repeat.nextDate, daysLate: 0 });
  }
  return items;
}

/**
 * Bills dated after today and inside the window. A bill counts once, and it
 * leaves this side on the day it is paid.
 */
export function unpaidBillItems(
  bills: readonly {
    id: string;
    name: string;
    cents: number;
    currency: string;
    day: string;
  }[],
  options: { today: string; by: string; currency: string | null; seen?: Set<string> },
): ComingUpItem[] {
  const code = (options.currency ?? "").trim().toUpperCase();
  const seen = options.seen ?? new Set<string>();
  const items: ComingUpItem[] = [];
  for (const bill of bills) {
    if (code && bill.currency.trim().toUpperCase() !== code) continue;
    if (bill.cents <= 0) continue;
    if (bill.day <= options.today || bill.day > options.by) continue;
    if (seen.has(bill.id)) continue;
    seen.add(bill.id);
    items.push({ name: bill.name, cents: bill.cents, day: bill.day, daysLate: 0 });
  }
  return items;
}

/** The page, where both sides sit on one list. The card links to its anchors. */
export const COMING_UP_PAGE_HREF = "/coming-up";

/** One page line: the day first, then the thing, the amount and its side. */
export type ComingUpPageRow = ComingUpRow & { side: string };

/** Every item in the window, on one list from the first day to the last. */
export function comingUpPageRows(
  facts: ComingUpFacts,
  currency: string | null,
): ComingUpPageRow[] {
  const byDay = (left: ComingUpItem, right: ComingUpItem) =>
    left.day.localeCompare(right.day) || left.name.localeCompare(right.name);
  return [
    ...facts.in.items.map((item) => ({ item, side: COMING_UP.side.in })),
    ...facts.out.items.map((item) => ({ item, side: COMING_UP.side.out })),
  ]
    .sort((left, right) => byDay(left.item, right.item))
    .map(({ item, side }) => ({ ...row(item, currency), side }));
}
