import { categoryLabel } from "@/lib/expense-shape";
import { invoiceTotalWords } from "@/lib/invoice-words";

/** Where the spending goes in the last 90 days, by category, on Reports. */
export const REPORT_EXPENSE_CATEGORIES_DAYS = 90;
export const REPORT_EXPENSE_CATEGORIES_ROWS = 5;

export const REPORT_EXPENSE_CATEGORIES = {
  title: "Where your spending goes",
  description:
    "The five categories that took the most money in the last 90 days, with the share of the total each one took.",
  empty: "No expenses recorded in the last 90 days.",
  expensesLink: "View expenses",
  other: "Other",
  infoTitle: "Where your spending goes",
  infoBody:
    "This block adds the expenses you recorded in the last 90 days in your business currency and groups them by category, biggest first. The share is that category's amount as a whole percentage of the total. The top five show, and the rest sit on one Other row. Each row opens the Expenses page filtered to that category. Expenses in another currency are not counted, and the 90 days follow your business time zone.",
} as const;

export type ExpenseCategoryRow = {
  key: string;
  label: string;
  amountCents: number;
  sharePercent: number;
  href: string;
};

export type ExpenseCategorySummary = {
  totalCents: number;
  rows: ExpenseCategoryRow[];
  othersCents: number;
  othersCount: number;
  otherCurrencies: string[];
  headline: string | null;
};

export function expenseCategoryHref(key: string): string {
  const params = new URLSearchParams();
  if (key) params.set("category", key);
  const query = params.toString();
  return query ? `/expenses?${query}` : "/expenses";
}

/** One line: "$1,240.00 spent in the last 90 days. Most of it went to Software, $480.00." */
export function expenseCategoryHeadline(
  totalCents: number,
  top: { label: string; amountCents: number } | null,
  currency: string | null,
): string | null {
  if (totalCents <= 0) return null;
  const total = invoiceTotalWords(totalCents, currency);
  const money = (cents: number) => invoiceTotalWords(cents, currency);
  if (!top) return `${total} spent in the last 90 days.`;
  return `${total} spent in the last 90 days. Most of it went to ${top.label}, ${money(top.amountCents)}.`;
}

/**
 * The 90 day shape of spending, in the business currency only. The stored
 * category is grouped trimmed and case-insensitively, so "Hosting" and
 * " hosting " land on one row.
 */
export type ExpenseCategoryTotal = {
  totalCents: number;
  rows: Array<{ key: string; label: string; amountCents: number }>;
  otherCurrencies: string[];
};

/** Every category of the window, biggest first, one currency only. */
export function expenseCategoryTotals(
  rows: ReadonlyArray<{
    spentOn: string;
    category: string | null;
    currency: string | null;
    amountCents: number | string;
  }>,
  options: { from: string; to: string; currency: string | null },
): ExpenseCategoryTotal {
  const code = options.currency ? options.currency.toUpperCase() : null;
  const totals = new Map<string, number>();
  const others = new Set<string>();
  let totalCents = 0;

  for (const row of rows) {
    const day = (row.spentOn ?? "").slice(0, 10);
    if (!day || day < options.from || day > options.to) continue;
    const rowCurrency = (row.currency ?? "").toUpperCase();
    if (rowCurrency !== code) {
      if (rowCurrency) others.add(rowCurrency);
      continue;
    }
    const amount = Math.round(Number(row.amountCents ?? 0));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    totalCents += amount;
    const key = (row.category ?? "").trim().toLowerCase();
    totals.set(key, (totals.get(key) ?? 0) + amount);
  }

  const sorted = [...totals.entries()].toSorted(
    ([leftKey, leftCents], [rightKey, rightCents]) =>
      rightCents - leftCents || leftKey.localeCompare(rightKey),
  );
  return {
    totalCents,
    rows: sorted.map(([key, amountCents]) => ({ key, label: categoryLabel(key), amountCents })),
    otherCurrencies: [...others].toSorted(),
  };
}

export function buildExpenseCategorySummary(
  rows: ReadonlyArray<{
    spentOn: string;
    category: string | null;
    currency: string | null;
    amountCents: number | string;
  }>,
  options: { from: string; to: string; currency: string | null },
): ExpenseCategorySummary {
  const breakdown = expenseCategoryTotals(rows, options);
  const totalCents = breakdown.totalCents;
  const sorted = breakdown.rows.map((row) => [row.key, row.amountCents] as const);
  const others = new Set(breakdown.otherCurrencies);
  const top = sorted.slice(0, REPORT_EXPENSE_CATEGORIES_ROWS);
  const rest = sorted.slice(REPORT_EXPENSE_CATEGORIES_ROWS);

  const categoryRows: ExpenseCategoryRow[] = top.map(([key, amountCents]) => ({
    key,
    label: categoryLabel(key),
    amountCents,
    sharePercent: totalCents > 0 ? Math.round((amountCents / totalCents) * 100) : 0,
    href: expenseCategoryHref(key),
  }));

  return {
    totalCents,
    rows: categoryRows,
    othersCents: rest.reduce((sum, [, amountCents]) => sum + amountCents, 0),
    othersCount: rest.length,
    otherCurrencies: [...others].toSorted(),
    headline: expenseCategoryHeadline(totalCents, categoryRows[0] ?? null, options.currency),
  };
}

/** "Expenses in EUR are not counted." Names the code, never adds it in. */
export function otherExpenseCurrencyWords(codes: readonly string[]): string | null {
  if (codes.length === 0) return null;
  if (codes.length === 1) return `Expenses in ${codes[0]} are not counted.`;
  return `Expenses in ${codes.slice(0, -1).join(", ")} and ${codes.at(-1)} are not counted.`;
}
