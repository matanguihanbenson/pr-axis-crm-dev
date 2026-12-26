import { EXPENSE_CATEGORY_LABEL, isExpenseCategory } from "@/lib/expenses";

export const EXPENSE_SHAPE_RANGES = ["this_month", "last_month"] as const;
export type ExpenseShapeRange = (typeof EXPENSE_SHAPE_RANGES)[number];

export const EXPENSE_SHAPE_RANGE_LABEL: Record<ExpenseShapeRange, string> = {
  this_month: "This month",
  last_month: "Last month",
};

/** When another currency is present, the card says, for example, "Expenses in EUR are not counted." */
export const EXPENSE_SHAPE = {
  title: "Where your money went",
  description: "The five categories that took the most money in this range, with the share of the total each one took.",
  empty: "No money came in or out in this range.",
  noCurrency: "Set a business currency to see where your money went.",
  everyoneElse: "Everything else",
  allCategories: "All categories",
} as const;

export type ExpenseShapeRow = {
  /** The stored category, trimmed and lower cased, or "" when it is blank. */
  key: string;
  label: string;
  amountCents: number;
  sharePercent: number;
};

export type ExpenseShape = {
  totalCents: number;
  rows: ExpenseShapeRow[];
  othersCents: number;
  othersCount: number;
  otherCurrencies: string[];
};

const TOP_ROWS = 5;

/** The calendar month a range names, as YYYY-MM. */
export function expenseShapeMonth(today: string, range: ExpenseShapeRange): string {
  const [year, month] = today.slice(0, 7).split("-").map((part) => Number(part));
  if (!year || !month) return today.slice(0, 7);
  if (range === "this_month") return `${year}-${String(month).padStart(2, "0")}`;
  const previous = month === 1 ? 12 : month - 1;
  const previousYear = month === 1 ? year - 1 : year;
  return `${previousYear}-${String(previous).padStart(2, "0")}`;
}

/**
 * The shape of one month of spending, in the business currency only. The stored
 * category is grouped trimmed and case-insensitively, so "Hosting" and
 * " hosting " land on one row. Another currency is named, never added in.
 */
export function expenseShape(
  rows: ReadonlyArray<{ spentOn: string; category: string; currency: string; amountCents: number }>,
  options: { month: string; currency: string | null },
): ExpenseShape {
  const code = options.currency ? options.currency.toUpperCase() : null;
  const totals = new Map<string, number>();
  const others = new Set<string>();
  let totalCents = 0;
  for (const row of rows) {
    const rowCurrency = (row.currency ?? "").toUpperCase();
    if (rowCurrency !== code) {
      if (rowCurrency) others.add(rowCurrency);
      continue;
    }
    if (!row.spentOn.startsWith(`${options.month}-`)) continue;
    const amount = Number(row.amountCents);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    totalCents += amount;
    const key = row.category.trim().toLowerCase();
    totals.set(key, (totals.get(key) ?? 0) + amount);
  }

  const sorted = [...totals.entries()].toSorted(
    ([leftKey, leftCents], [rightKey, rightCents]) =>
      rightCents - leftCents || leftKey.localeCompare(rightKey),
  );
  const top = sorted.slice(0, TOP_ROWS);
  const rest = sorted.slice(TOP_ROWS);

  return {
    totalCents,
    rows: top.map(([key, amountCents]) => ({
      key,
      label: categoryLabel(key),
      amountCents,
      sharePercent: totalCents > 0 ? Math.round((amountCents / totalCents) * 100) : 0,
    })),
    othersCents: rest.reduce((sum, [, amountCents]) => sum + amountCents, 0),
    othersCount: rest.length,
    otherCurrencies: [...others].toSorted(),
  };
}

/** "Hosting and domains, $420, 34%" as one plain line. */
export function expenseShapeWords(
  row: Pick<ExpenseShapeRow, "label" | "amountCents" | "sharePercent">,
  money: string,
): string {
  return `${row.label}, ${money}, ${row.sharePercent}%`;
}

/** The stored code is shown with the app's own label, and a blank one plainly. */
export function categoryLabel(key: string): string {
  if (!key) return "No category";
  return isExpenseCategory(key) ? EXPENSE_CATEGORY_LABEL[key] : key.charAt(0).toUpperCase() + key.slice(1);
}
