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
  moreToSpend: (amount: string, day: string) =>
    `You should have ${amount} more to spend by ${day}.`,
  short: (amount: string, day: string) => `You may be ${amount} short by ${day}.`,
  even: (day: string) => `Money in should match money out by ${day}.`,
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
};

/** "Ana Studio — ₱12,000.00 · 4 January", then " · 3 days late" when late. */
export function comingUpLine(
  item: ComingUpItem,
  currency: string | null,
  separator = " — ",
): string {
  const head = `${item.name}${separator}${formatMoney(item.cents / 100, currency)} · ${paymentDayWords(item.day)}`;
  if (item.daysLate <= 0) return head;
  return `${head} · ${item.daysLate === 1 ? "1 day late" : `${item.daysLate} days late`}`;
}

function total(items: readonly ComingUpItem[]): number {
  return items.reduce((sum, item) => sum + item.cents, 0);
}

/**
 * The two sides of the next 30 days, each amount moved to the side's own total,
 * and the one sentence that compares them.
 */
export function buildComingUp(input: {
  in: readonly ComingUpItem[];
  out: readonly ComingUpItem[];
  by: string;
  currency: string | null;
}): { facts: ComingUpFacts; sentence: string; lines: string[] } {
  const byDay = (left: ComingUpItem, right: ComingUpItem) =>
    left.day.localeCompare(right.day) || left.name.localeCompare(right.name);
  const inSide: ComingUpSide = {
    cents: total(input.in),
    items: [...input.in].sort(byDay),
  };
  const outSide: ComingUpSide = {
    cents: total(input.out),
    items: [...input.out].sort(byDay),
  };
  const facts: ComingUpFacts = {
    in: inSide,
    out: outSide,
    by: input.by,
    empty: inSide.items.length === 0 && outSide.items.length === 0,
  };
  const day = paymentDayWords(input.by);
  const difference = inSide.cents - outSide.cents;
  const sentence =
    difference > 0
      ? COMING_UP.moreToSpend(formatMoney(difference / 100, input.currency), day)
      : difference < 0
        ? COMING_UP.short(formatMoney(-difference / 100, input.currency), day)
        : COMING_UP.even(day);
  const lines = [...inSide.items, ...outSide.items]
    .sort(byDay)
    .slice(0, 4)
    .map((item) => comingUpLine(item, input.currency));
  return { facts, sentence, lines };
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
