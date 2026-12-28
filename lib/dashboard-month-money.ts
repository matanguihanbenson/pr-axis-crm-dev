import { MONEY, daysLateWords } from "@/lib/money-words";
import { REPORT_MONEY, type ReportMoneyTotals } from "@/lib/report-money";
import { formatMoney } from "@/lib/utils/money";

export const DASHBOARD_MONTH_MONEY = {
  title: "Your money this month",
  description: "What came in, what went out and what is still owed this month.",
  infoTitle: "Your money this month",
  infoBody:
    "Money in adds the payments you recorded this month and money out adds the expenses recorded this month, with the same rules as Reports. Refunds count on the day the money went back. What you kept is money in minus money out. Owed to you counts sent invoices with a balance today, and the oldest line names the oldest late invoice. The month and late days follow your business time zone.",
  empty: "No money has moved this month yet.",
  reportsLink: "See your reports",
  owedLink: "See what is owed",
  reportsHref: "/reports",
  owedHref: "/reports?view=owed",
  noCustomer: MONEY.noCustomer,
  inLine: (words: string) => `${words} came in`,
  backLine: (words: string) => `${words} went back`,
  outLine: (words: string) => `${words} went out`,
  owedLine: (words: string) => `${words} is owed to you`,
  oldestLine: (client: string, days: number) => `Oldest: ${client}, ${daysLateWords(days)}.`,
  keptLine: (words: string) => `You kept ${words} so far.`,
  downLine: (words: string) => `You are ${words} down so far.`,
  evenLine: REPORT_MONEY.even,
} as const;

export type DashboardMonthOldest = {
  clientName: string | null;
  daysLate: number;
};

export type DashboardMonthMoneyWords = {
  moved: boolean;
  inLine: string | null;
  backLine: string | null;
  outLine: string | null;
  monthLine: string | null;
  emptyLine: string | null;
  owedLine: string | null;
  oldestLine: string | null;
};

/**
 * The card speaks for one currency: the business currency. When the business
 * has no currency set, the first row is the one the Reports money block puts
 * first, so both screens use the same row.
 */
export function businessMoneyRow(
  rows: ReadonlyArray<ReportMoneyTotals>,
  currency: string | null,
): ReportMoneyTotals | null {
  const code = (currency ?? "").trim().toUpperCase();
  if (!code) return rows[0] ?? null;
  return rows.find((row) => row.currency.toUpperCase() === code) ?? null;
}

function whole(value: number): number {
  return Number.isFinite(value) ? Math.round(value) : 0;
}

/**
 * All card words come from the Reports money row and the existing owed read.
 * The kept or down sentence uses the row's leftCents, the same number and rule
 * the Reports money block uses, so the two can never disagree.
 */
export function dashboardMonthMoneyWords({
  rows,
  owedCents,
  oldest,
  currency,
}: {
  rows: ReadonlyArray<ReportMoneyTotals>;
  owedCents: number;
  oldest: DashboardMonthOldest | null;
  currency: string | null;
}): DashboardMonthMoneyWords {
  const row = businessMoneyRow(rows, currency);
  const moneyCode = row?.currency ?? ((currency ?? "").trim().toUpperCase() || null);
  const inCents = row ? whole(row.inCents) : 0;
  const outCents = row ? whole(row.outCents) : 0;
  const refundedCents = row ? Math.max(0, whole(row.refundedCents ?? 0)) : 0;
  const moved = Boolean(row) && (inCents !== 0 || outCents !== 0 || refundedCents > 0);
  const owed = Math.max(0, whole(owedCents));
  const late = oldest && oldest.daysLate > 0 ? oldest : null;

  const leftCents = row
    ? whole(row.leftCents ?? inCents - outCents)
    : 0;

  let monthLine: string | null = null;
  if (moved && row) {
    if (leftCents > 0) {
      monthLine = DASHBOARD_MONTH_MONEY.keptLine(formatMoney(leftCents / 100, moneyCode));
    } else if (leftCents < 0) {
      monthLine = DASHBOARD_MONTH_MONEY.downLine(formatMoney(-leftCents / 100, moneyCode));
    } else {
      monthLine = DASHBOARD_MONTH_MONEY.evenLine;
    }
  }

  const owedLine =
    moved || owed > 0 || late
      ? DASHBOARD_MONTH_MONEY.owedLine(formatMoney(owed / 100, moneyCode))
      : null;
  const oldestLine = late
    ? DASHBOARD_MONTH_MONEY.oldestLine(late.clientName?.trim() || DASHBOARD_MONTH_MONEY.noCustomer, late.daysLate)
    : null;

  return {
    moved,
    inLine: moved ? DASHBOARD_MONTH_MONEY.inLine(formatMoney(inCents / 100, moneyCode)) : null,
    backLine:
      moved && refundedCents > 0
        ? DASHBOARD_MONTH_MONEY.backLine(formatMoney(refundedCents / 100, moneyCode))
        : null,
    outLine: moved ? DASHBOARD_MONTH_MONEY.outLine(formatMoney(outCents / 100, moneyCode)) : null,
    monthLine,
    emptyLine: moved ? null : DASHBOARD_MONTH_MONEY.empty,
    owedLine,
    oldestLine,
  };
}
