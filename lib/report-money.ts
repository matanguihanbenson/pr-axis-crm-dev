import { invoiceMoneyWords } from "@/lib/invoice-words";
import type { ReportRangeSlug } from "@/lib/report-links";

export const REPORT_MONEY = {
  infoTitle: "Money for the range",
  infoBody:
    "Money in adds the payments you recorded in this range. Spending adds the expenses recorded in this range. What you kept is money in minus spending, so it can be a minus amount when you spent more than came in. Each currency is counted on its own and currencies are never added together. The range and its days follow your business time zone.",
  moneyIn: "Money in",
  spending: "Spending",
  kept: "What you kept",
  down: "Down. You spent more than came in.",
  even: "Money in and money out are the same.",
  noPayments: "No payments yet.",
  noExpenses: "No expenses recorded yet.",
  noActivity: "No payments or expenses in this range.",
  paymentsLink: "View payments",
  refundedThisYear: "this year",
  refundedThisMonth: "this month",
  refundedInRange: "in this range",
  expensesLink: "View expenses",
} as const;

export function reportMoneyTitle(rangeLabel: string): string {
  if (!rangeLabel) return "Money this month";
  return `Money ${rangeLabel.charAt(0).toLowerCase()}${rangeLabel.slice(1)}`;
}

export function moneyCountLine(count: number, kind: "payment" | "expense"): string {
  if (count === 0) return kind === "payment" ? REPORT_MONEY.noPayments : REPORT_MONEY.noExpenses;
  const many = count === 1 ? kind : `${kind}s`;
  return count === 1 ? `From 1 ${many}.` : `From ${count.toLocaleString("en-US")} ${many}.`;
}

export function leftOverLine(leftCents: number): string {
  if (leftCents < 0) return REPORT_MONEY.down;
  if (leftCents === 0) return REPORT_MONEY.even;
  return "";
}

/** "this year", "this month" or "in this range", for the refund line. */
export function reportMoneyRefundedWhen(range: ReportRangeSlug): string {
  if (range === "this-year") return REPORT_MONEY.refundedThisYear;
  if (range === "this-month" || range === "last-month") return REPORT_MONEY.refundedThisMonth;
  return REPORT_MONEY.refundedInRange;
}

export function moneyWords(cents: number, currency: string): string {
  return invoiceMoneyWords(Math.round(cents), currency);
}

export type ReportMoneyRow = {
  currency: string;
  inCents: number;
  outCents: number;
  inCount: number;
  outCount: number;
};

export type ReportMoneyTotals = ReportMoneyRow & {
  leftCents: number;
  /** Money that came back in the range, counted on its refund day. */
  refundedCents?: number;
};

type RawReportMoneyRow = {
  currency?: unknown;
  in_cents?: unknown;
  in_count?: unknown;
  out_cents?: unknown;
  out_count?: unknown;
};

function whole(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}

function tally(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0;
}

/**
 * One line per currency, the business's own currency first, then the rest in
 * plain alphabetical order. Currencies are never added together.
 */
export function buildReportMoney(
  raw: unknown,
  primaryCurrency: string | null | undefined,
): ReportMoneyTotals[] {
  const list = Array.isArray(raw) ? raw : [];
  const rows = new Map<string, ReportMoneyTotals>();
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as RawReportMoneyRow;
    const currency = typeof row.currency === "string" ? row.currency.trim().toUpperCase() : "";
    if (!currency) continue;
    const inCents = whole(row.in_cents);
    const outCents = whole(row.out_cents);
    const inCount = tally(row.in_count);
    const outCount = tally(row.out_count);
    if (inCents === 0 && outCents === 0 && inCount === 0 && outCount === 0) continue;
    rows.set(currency, {
      currency,
      inCents,
      outCents,
      inCount,
      outCount,
      leftCents: inCents - outCents,
    });
  }
  const primary = (primaryCurrency ?? "").trim().toUpperCase();
  return [...rows.values()].sort((left, right) => {
    if (primary) {
      if (left.currency === primary) return -1;
      if (right.currency === primary) return 1;
    }
    return left.currency.localeCompare(right.currency);
  });
}

export function reportMoneyEmpty(rows: ReadonlyArray<ReportMoneyTotals>): boolean {
  return rows.length === 0;
}

/**
 * The Expenses list filters by this month and last month only, so any other
 * range opens the plain list with no filter.
 */
export function reportMoneyExpensesHref(slug: ReportRangeSlug): string {
  if (slug === "this-month" || slug === "last-month") return `/expenses?filter=${slug}`;
  return "/expenses";
}

export function reportMoneyPaymentsHref(slug: ReportRangeSlug): string {
  return `/invoices?range=${slug}&filter=payments`;
}
