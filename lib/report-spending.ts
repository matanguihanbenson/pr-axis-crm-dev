import { categoryLabel } from "@/lib/expense-shape";
import { invoiceTotalWords } from "@/lib/invoice-words";
import { otherExpenseCurrencyWords } from "@/lib/report-expense-categories";

/** The three stretches of the Where your money goes view, kept in the URL. */
export const SPENDING_STRETCHES = ["this_month", "last_3", "this_year"] as const;
export type SpendingStretch = (typeof SPENDING_STRETCHES)[number];

export const SPENDING_STRETCH_LABEL: Record<SpendingStretch, string> = {
  this_month: "This month",
  last_3: "Last 3 months",
  this_year: "This year",
};

export function isSpendingStretch(value: string | undefined): value is SpendingStretch {
  return (SPENDING_STRETCHES as readonly string[]).includes(value ?? "");
}

export const SPENDING = {
  title: "Where your money goes",
  tab: "Where your money goes",
  description:
    "Every category you paid this stretch, biggest first, with its share of everything you spent.",
  empty: "You have not recorded any spending in this stretch.",
  add: "Add an expense",
  close: "Your spending is close to the months before.",
  before: {
    this_month: "the month before",
    last_3: "the 3 months before",
    this_year: "the year before",
  },
} as const;

export type SpendingMonthRow = {
  monthStart: string;
  category: string | null;
  currency: string | null;
  amountCents: number | string;
};

export type SpendingRow = {
  key: string;
  label: string;
  amountCents: number;
  sharePercent: number;
  href: string;
};

export type SpendingSummary = {
  totalCents: number;
  rows: SpendingRow[];
  shareRows: Array<{ key: string; label: string; amountCents: number; sharePercent: number }>;
  change: string | null;
  otherCurrencies: string[];
  quietLine: string | null;
};

/** The months a stretch covers, newest last, and the same stretch before it. */
export function spendingMonths(
  today: string,
  stretch: SpendingStretch,
): { months: string[]; previous: string[] } {
  const [yearPart, monthPart] = today.slice(0, 7).split("-");
  const year = Number(yearPart);
  const month = Number(monthPart);
  const key = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
  if (stretch === "this_month") {
    const previous = month === 1 ? key(year - 1, 12) : key(year, month - 1);
    return { months: [key(year, month)], previous: [previous] };
  }
  if (stretch === "last_3") {
    const months: string[] = [];
    const previous: string[] = [];
    for (let back = 2; back >= 0; back -= 1) {
      const index = year * 12 + (month - 1) - back;
      months.push(key(Math.floor(index / 12), (index % 12) + 1));
    }
    for (let back = 5; back >= 3; back -= 1) {
      const index = year * 12 + (month - 1) - back;
      previous.push(key(Math.floor(index / 12), (index % 12) + 1));
    }
    return { months, previous };
  }
  const months: string[] = [];
  const previous: string[] = [];
  for (let m = 1; m <= month; m += 1) {
    months.push(key(year, m));
    previous.push(key(year - 1, m));
  }
  return { months, previous };
}

function totalsFor(
  rows: ReadonlyArray<SpendingMonthRow>,
  months: ReadonlySet<string>,
  currency: string,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (!months.has((row.monthStart ?? "").slice(0, 7))) continue;
    if ((row.currency ?? "").toUpperCase() !== currency) continue;
    const amount = Math.round(Number(row.amountCents ?? 0));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const key = (row.category ?? "").trim().toLowerCase();
    totals.set(key, (totals.get(key) ?? 0) + amount);
  }
  return totals;
}

export function spendingCategoryHref(key: string, stretch: SpendingStretch): string {
  const params = new URLSearchParams();
  if (key) params.set("category", key);
  params.set("range", stretch);
  return `/expenses?${params.toString()}`;
}

/**
 * The spending of one stretch, from the month and category totals the database
 * already keeps. Only the business currency is added; another currency is named
 * and never counted. The comparison is against the same stretch before.
 */
export function buildSpending(
  rows: ReadonlyArray<SpendingMonthRow>,
  options: { today: string; stretch: SpendingStretch; currency: string | null },
): SpendingSummary {
  const code = options.currency ? options.currency.toUpperCase() : "";
  const window = spendingMonths(options.today, options.stretch);
  const totals = totalsFor(rows, new Set(window.months), code);
  const before = totalsFor(rows, new Set(window.previous), code);
  const otherCurrencies = new Set(
    rows
      .filter((row) => window.months.includes((row.monthStart ?? "").slice(0, 7)))
      .map((row) => (row.currency ?? "").toUpperCase())
      .filter((rowCode) => rowCode && rowCode !== code),
  );

  const sorted = [...totals.entries()].toSorted(
    ([leftKey, leftCents], [rightKey, rightCents]) =>
      rightCents - leftCents || leftKey.localeCompare(rightKey),
  );
  const totalCents = sorted.reduce((sum, [, cents]) => sum + cents, 0);
  const shareRows = sorted.map(([key, amountCents]) => ({
    key,
    label: categoryLabel(key),
    amountCents,
    sharePercent: totalCents > 0 ? Math.round((amountCents / totalCents) * 100) : 0,
  }));
  const money = (cents: number) => invoiceTotalWords(cents, options.currency);

  let changedKey: string | null = null;
  let changedDelta = 0;
  for (const [key, amountCents] of sorted) {
    const delta = amountCents - (before.get(key) ?? 0);
    if (Math.abs(delta) > Math.abs(changedDelta)) {
      changedDelta = delta;
      changedKey = key;
    }
  }
  const change =
    changedKey && changedDelta !== 0
      ? `You spent ${money(Math.abs(changedDelta))} ${changedDelta > 0 ? "more" : "less"} on ${categoryLabel(changedKey)} than ${SPENDING.before[options.stretch]}.`
      : sorted.length > 0
        ? SPENDING.close
        : null;

  return {
    totalCents,
    rows: shareRows.map((row) => ({
      ...row,
      href: spendingCategoryHref(row.key, options.stretch),
    })),
    shareRows,
    change,
    otherCurrencies: [...otherCurrencies].toSorted(),
    quietLine: otherExpenseCurrencyWords([...otherCurrencies].toSorted()),
  };
}
