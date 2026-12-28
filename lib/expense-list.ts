import { EXPENSE, previousMonth } from "@/lib/expenses";

/** The plain lines the Expenses list shows when a filter has no rows. */
export const EXPENSE_LIST_EMPTY = {
  none: EXPENSE.empty,
  "this-month": "No expenses this month.",
  "last-month": "No expenses last month.",
  "missing-receipt": "No expenses are missing a receipt.",
  recurring: "No repeat rules yet.",
  "paid-and-unpaid": "No expense or bill yet.",
} as const;

export const EXPENSE_STRIP = [
  { key: "this-month", label: "This month" },
  { key: "last-month", label: "Last month" },
  { key: "missing-receipt", label: "Missing a receipt" },
  { key: "recurring", label: "Recurring" },
  { key: "paid-and-unpaid", label: "Paid and not paid yet" },
] as const;

export type ExpenseStripFilter = (typeof EXPENSE_STRIP)[number]["key"];

export const EXPENSE_STRIP_FILTERS = [
  "this-month",
  "last-month",
  "missing-receipt",
  "recurring",
  "paid-and-unpaid",
] as const;

export function expenseStripLabel(filter: ExpenseStripFilter): string {
  return EXPENSE_STRIP.find((entry) => entry.key === filter)?.label ?? "";
}

export function expenseStripEmptyLine(filter: ExpenseStripFilter): string {
  return EXPENSE_LIST_EMPTY[filter];
}

export function expenseCountWords(count: number): string {
  return count === 1 ? "1 expense" : `${count} expenses`;
}

export function expenseRepeatWords(count: number): string {
  return count === 1 ? "1 repeat rule" : `${count} repeat rules`;
}

/**
 * The current month, the month before it and their date bounds. The day passed
 * in is the business's own day, so the month turns at the business time zone.
 */
export function expenseStripMonths(today: string): {
  thisMonth: string;
  lastMonth: string;
  thisMonthStart: string;
  nextMonthStart: string;
  lastMonthStart: string;
} {
  const thisMonth = today.slice(0, 7);
  const year = Number(thisMonth.slice(0, 4));
  const monthNumber = Number(thisMonth.slice(5, 7));
  const nextMonth =
    monthNumber === 12
      ? `${year + 1}-01`
      : `${year}-${String(monthNumber + 1).padStart(2, "0")}`;
  const lastMonth = previousMonth(thisMonth);
  return {
    thisMonth,
    lastMonth,
    thisMonthStart: `${thisMonth}-01`,
    nextMonthStart: `${nextMonth}-01`,
    lastMonthStart: `${lastMonth}-01`,
  };
}

export type ExpenseStripMonthRow = {
  spentOn: string;
  currency: string;
  amountCents: number;
  rowCount: number;
};

export type ExpenseStripReceiptRow = {
  currency: string;
  totalCents: number;
  rowCount?: number;
};

export type ExpenseStripRepeatRow = {
  currency: string;
  ruleCount: number;
  monthlyCents: number;
};

export type ExpenseStripSummary = {
  thisMonthCents: number;
  thisMonthCount: number;
  lastMonthCents: number;
  missingReceiptCents: number;
  recurringCount: number;
  recurringMonthlyCents: number;
  /** Paid money plus the bills still waiting to be paid, in one currency. */
  paidAndUnpaidCents: number;
  paidAndUnpaidCount: number;
};

/** The four strip numbers, all in one currency, from the grouped database totals. */
export function expenseStripSummary({
  monthRows,
  missingReceiptRows,
  repeatRows,
  today,
  currency,
  unpaidRows = [],
}: {
  monthRows: ReadonlyArray<ExpenseStripMonthRow>;
  missingReceiptRows: ReadonlyArray<ExpenseStripReceiptRow>;
  repeatRows: ReadonlyArray<ExpenseStripRepeatRow>;
  today: string;
  currency: string;
  unpaidRows?: ReadonlyArray<{ currency: string; amountCents: number }>;
}): ExpenseStripSummary {
  const months = expenseStripMonths(today);
  let thisMonthCents = 0;
  let thisMonthCount = 0;
  let lastMonthCents = 0;
  for (const row of monthRows) {
    if (row.currency !== currency) continue;
    const month = row.spentOn.slice(0, 7);
    if (month === months.thisMonth) {
      thisMonthCents += row.amountCents;
      thisMonthCount += row.rowCount;
    } else if (month === months.lastMonth) {
      lastMonthCents += row.amountCents;
    }
  }
  const missingReceiptCents = missingReceiptRows
    .filter((row) => row.currency === currency)
    .reduce((sum, row) => sum + row.totalCents, 0);
  let recurringCount = 0;
  let recurringMonthlyCents = 0;
  for (const row of repeatRows) {
    if (row.currency !== currency) continue;
    recurringCount += row.ruleCount;
    recurringMonthlyCents += row.monthlyCents;
  }
  const paidCents = monthRows
    .filter((row) => row.currency === currency)
    .reduce((sum, row) => sum + row.amountCents, 0);
  const paidCount = monthRows
    .filter((row) => row.currency === currency)
    .reduce((sum, row) => sum + row.rowCount, 0);
  const waiting = unpaidRows.filter((row) => row.currency === currency);
  return {
    thisMonthCents,
    thisMonthCount,
    lastMonthCents,
    missingReceiptCents,
    recurringCount,
    recurringMonthlyCents,
    paidAndUnpaidCents: paidCents + waiting.reduce((sum, row) => sum + row.amountCents, 0),
    paidAndUnpaidCount: paidCount + waiting.length,
  };
}

export function expenseListHref({
  filter,
  page,
}: {
  filter?: string | null;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (filter && filter !== "all") params.set("filter", filter);
  if (page && page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/expenses?${text}` : "/expenses";
}

/** A strip press filters the list; a second press on the active filter clears it. */
export function expenseStripHref({
  filter,
  active,
}: {
  filter: ExpenseStripFilter;
  active: boolean;
}): string {
  return expenseListHref({ filter: active ? undefined : filter });
}
