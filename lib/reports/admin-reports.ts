import { dateInZone, zonedTimeToUtc } from "@/lib/booking";
import { PLAN_LABEL } from "@/lib/plans";

/**
 * The date ranges and plain calculations behind `/admin/reports`. This module
 * is pure so the page, the loader and the tests share one answer for a month
 * boundary, a currency split and recurring revenue.
 */

export const ADMIN_REPORT_TIME_ZONE = "Asia/Manila";
export const NOT_TRACKED = "Not tracked yet";

export const ADMIN_REPORT_RANGES = ["this_month", "last_month", "last_6_months"] as const;
export type AdminReportRangeKey = (typeof ADMIN_REPORT_RANGES)[number];

export type AdminReportMonth = {
  key: string;
  shortLabel: string;
  fullLabel: string;
  startIso: string;
  endIso: string;
};

export type AdminReportRange = {
  key: AdminReportRangeKey;
  title: string;
  label: string;
  selectedLabel: string;
  previousLabel: string;
  startIso: string;
  endIso: string;
  previousStartIso: string;
  previousEndIso: string;
  months: AdminReportMonth[];
};

export type AdminReportUpgrade = {
  plan: string | null;
  paidAt: string;
};

export type AdminReportPaidOrder = {
  currency: string;
  amountCents: number;
};

export type AdminReportPeriodTotals = {
  paid: Record<string, number>;
  paidOrders: AdminReportPaidOrder[];
  slotsBought: number;
  slotsPaid: Record<string, number>;
  upgrades: AdminReportUpgrade[];
  failedCount: number;
  failed: Record<string, number>;
};

export type AdminReportTotals = {
  plans: Record<"starter" | "crm_system" | "full_automate", number>;
  activeSlots: number;
  period: AdminReportPeriodTotals;
  previous: AdminReportPeriodTotals;
  months: Array<{
    key: string;
    paid: Record<string, number>;
    churnLost: number;
    churnBase: number | null;
  }>;
};

export type AdminReportPlanPrices = Record<
  "starter" | "crm_system" | "full_automate",
  { priceCents: number | null; pricePhpCentavos: number | null }
>;

export type AdminReportChurnReason = "not_started" | "no_base" | "no_base_accounts";

export type AdminReportMonthChurn = {
  key: string;
  fullLabel: string;
  shortLabel: string;
  lostAccounts: number;
  baseAccounts: number | null;
  ratePercent: number | null;
  reason: AdminReportChurnReason | null;
};

export type AdminReportCurrencyFee = {
  currency: string;
  paidCents: number;
  feeCents: number | null;
  keptCents: number | null;
};

export type AdminReportData = {
  range: AdminReportRange;
  totals: AdminReportTotals;
  prices: AdminReportPlanPrices;
  fees: {
    period: Record<string, AdminReportCurrencyFee>;
    previous: Record<string, AdminReportCurrencyFee>;
  };
  churn: AdminReportMonthChurn[];
};

type MonthRef = { year: number; month: number };

function normalizeMonth(year: number, month: number): MonthRef {
  const total = year * 12 + (month - 1);
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 + 1 };
}

function addMonths(ref: MonthRef, delta: number): MonthRef {
  return normalizeMonth(ref.year, ref.month + delta);
}

function padded(value: number): string {
  return String(value).padStart(2, "0");
}

function monthKey(ref: MonthRef): string {
  return `${ref.year}-${padded(ref.month)}`;
}

function monthStartIso(ref: MonthRef): string {
  return zonedTimeToUtc(`${monthKey(ref)}-01`, "00:00", ADMIN_REPORT_TIME_ZONE).toISOString();
}

function monthLabelFromRef(ref: MonthRef, style: "short" | "long"): string {
  return new Intl.DateTimeFormat("en-US", {
    month: style === "short" ? "short" : "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${monthKey(ref)}-01T12:00:00Z`));
}

export function adminReportMonthLabel(key: string, style: "short" | "long" = "long"): string {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month) return key;
  return monthLabelFromRef(normalizeMonth(year, month), style);
}

export function parseAdminReportRange(value: string | undefined): AdminReportRangeKey {
  return ADMIN_REPORT_RANGES.includes(value as AdminReportRangeKey)
    ? (value as AdminReportRangeKey)
    : "this_month";
}

export function adminReportRange(
  key: AdminReportRangeKey,
  now: Date = new Date(),
): AdminReportRange {
  const today = dateInZone(now, ADMIN_REPORT_TIME_ZONE);
  const [year, month] = today.split("-").map(Number);
  const current = normalizeMonth(year || 1970, month || 1);
  const selectedMonth = key === "last_month" ? addMonths(current, -1) : current;

  let startRef: MonthRef;
  let endRef: MonthRef;
  let previousStartRef: MonthRef;
  let previousEndRef: MonthRef;
  let monthsEndRef: MonthRef;
  let title: string;
  let label: string;

  if (key === "last_6_months") {
    startRef = addMonths(current, -5);
    endRef = addMonths(current, 1);
    previousStartRef = addMonths(current, -11);
    previousEndRef = startRef;
    monthsEndRef = current;
    title = "Last 6 months";
    label = "the last 6 months";
  } else if (key === "last_month") {
    startRef = selectedMonth;
    endRef = addMonths(selectedMonth, 1);
    previousStartRef = addMonths(selectedMonth, -1);
    previousEndRef = selectedMonth;
    monthsEndRef = selectedMonth;
    title = "Last month";
    label = "last month";
  } else {
    startRef = selectedMonth;
    endRef = addMonths(selectedMonth, 1);
    previousStartRef = addMonths(selectedMonth, -1);
    previousEndRef = selectedMonth;
    monthsEndRef = selectedMonth;
    title = "This month";
    label = "this month";
  }

  const months: AdminReportMonth[] = Array.from({ length: 6 }, (_, index) => {
    const ref = addMonths(monthsEndRef, index - 5);
    const next = addMonths(ref, 1);
    return {
      key: monthKey(ref),
      shortLabel: monthLabelFromRef(ref, "short"),
      fullLabel: monthLabelFromRef(ref, "long"),
      startIso: monthStartIso(ref),
      endIso: monthStartIso(next),
    };
  });

  const selectedLabel =
    key === "last_6_months"
      ? `${monthLabelFromRef(startRef, "long")} to ${monthLabelFromRef(monthsEndRef, "long")}`
      : monthLabelFromRef(selectedMonth, "long");

  const previousLabel =
    key === "last_6_months"
      ? `${monthLabelFromRef(previousStartRef, "long")} to ${monthLabelFromRef(addMonths(previousEndRef, -1), "long")}`
      : monthLabelFromRef(previousStartRef, "long");

  return {
    key,
    title,
    label,
    selectedLabel,
    previousLabel,
    startIso: monthStartIso(startRef),
    endIso: monthStartIso(endRef),
    previousStartIso: monthStartIso(previousStartRef),
    previousEndIso: monthStartIso(previousEndRef),
    months,
  };
}

export function currencyCodes(...maps: Array<Record<string, number>>): string[] {
  const codes = new Set<string>(["PHP", "USD"]);
  for (const map of maps) {
    for (const code of Object.keys(map)) codes.add(code.toUpperCase());
  }
  return [...codes].sort((left, right) => {
    const rank = (code: string) => (code === "PHP" ? 0 : code === "USD" ? 1 : 2);
    return rank(left) - rank(right) || left.localeCompare(right);
  });
}

export function formatCents(
  cents: number | null | undefined,
  currency: string,
  empty: string = NOT_TRACKED,
): string {
  if (cents === null || cents === undefined) return empty;
  const code = currency.toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${code} ${(cents / 100).toFixed(2)}`;
  }
}

export function formatAmount(
  amounts: Record<string, number>,
  currency: string,
  empty: string = NOT_TRACKED,
): string {
  const value = amounts[currency.toUpperCase()];
  if (value === undefined) return formatCents(0, currency, empty);
  return formatCents(value, currency, empty);
}

type RecurringPlanRow = {
  plan: "starter" | "crm_system" | "full_automate";
  label: string;
  count: number;
  priceCents: number | null;
  pricePhpCentavos: number | null;
  mrrCents: number | null;
  mrrPhpCentavos: number | null;
};

export function recurringRevenue(
  plans: AdminReportTotals["plans"],
  prices: AdminReportPlanPrices,
): {
  rows: RecurringPlanRow[];
  paidAccounts: number;
  totalCents: number | null;
  totalPhpCentavos: number | null;
} {
  const rows = (["starter", "crm_system", "full_automate"] as const).map((plan) => {
    const count = plans[plan] ?? 0;
    const priceCents = prices[plan].priceCents;
    const pricePhpCentavos = prices[plan].pricePhpCentavos;
    const mrrCents =
      count === 0 ? 0 : priceCents === null ? null : count * priceCents;
    const mrrPhpCentavos =
      count === 0 ? 0 : pricePhpCentavos === null ? null : count * pricePhpCentavos;
    return {
      plan,
      label: PLAN_LABEL[plan],
      count,
      priceCents,
      pricePhpCentavos,
      mrrCents,
      mrrPhpCentavos,
    };
  });

  const totalCents = rows.some((row) => row.mrrCents === null)
    ? null
    : rows.reduce((sum, row) => sum + (row.mrrCents ?? 0), 0);
  const totalPhpCentavos = rows.some((row) => row.mrrPhpCentavos === null)
    ? null
    : rows.reduce((sum, row) => sum + (row.mrrPhpCentavos ?? 0), 0);

  return {
    rows,
    paidAccounts: plans.crm_system + plans.full_automate,
    totalCents,
    totalPhpCentavos,
  };
}

/**
 * Churn for one month is lost paying accounts divided by the paying accounts
 * saved at the start of that month. A month that has not started yet or has
 * no saved base row returns null with a plain reason, never a percentage from
 * today's count.
 */
export function computeChurnMonths(
  range: AdminReportRange,
  monthRows: AdminReportTotals["months"],
  now: Date = new Date(),
): AdminReportMonthChurn[] {
  const byKey = new Map(monthRows.map((row) => [row.key, row]));
  return range.months.map((month) => {
    const row = byKey.get(month.key);
    const lostAccounts = row?.churnLost ?? 0;
    const baseAccounts = row?.churnBase ?? null;
    const started = new Date(month.startIso).getTime() <= now.getTime();
    let reason: AdminReportChurnReason | null = null;
    if (!started) reason = "not_started";
    else if (baseAccounts === null) reason = "no_base";
    else if (baseAccounts <= 0) reason = "no_base_accounts";
    const ratePercent =
      reason === null && baseAccounts !== null && baseAccounts > 0
        ? Math.round((lostAccounts / baseAccounts) * 1000) / 10
        : null;
    return {
      key: month.key,
      fullLabel: month.fullLabel,
      shortLabel: month.shortLabel,
      lostAccounts,
      baseAccounts,
      ratePercent,
      reason,
    };
  });
}

export function formatChurnRate(percent: number): string {
  const value = Number.isFinite(percent) ? percent : 0;
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`;
}

export function churnMonthLine(month: AdminReportMonthChurn): string {
  if (month.reason === "not_started") return "This month has not started yet.";
  if (month.reason === "no_base") {
    return "No paying-account base was saved at the start of this month.";
  }
  if (month.reason === "no_base_accounts") {
    return "No accounts were paying at the start of this month.";
  }
  return `${formatChurnRate(month.ratePercent ?? 0)} (${month.lostAccounts} of ${month.baseAccounts} paying accounts at the start of the month)`;
}

/**
 * Six-month churn uses the same monthly bases added together: total lost
 * accounts divided by total paying accounts at the start of the counted
 * months. If any started month has no base row, no total is shown.
 */
export function sixMonthChurn(months: AdminReportMonthChurn[]): {
  ratePercent: number | null;
  line: string;
  missingBase: boolean;
} {
  const started = months.filter((month) => month.reason !== "not_started");
  if (started.length === 0) {
    return { ratePercent: null, line: "No month has started yet.", missingBase: false };
  }
  const missingBase = started.some((month) => month.reason === "no_base");
  if (missingBase) {
    return {
      ratePercent: null,
      line: "Some months have no starting base yet, so no total is shown.",
      missingBase: true,
    };
  }
  const totalBase = started.reduce((sum, month) => sum + (month.baseAccounts ?? 0), 0);
  if (totalBase <= 0) {
    return {
      ratePercent: null,
      line: "No accounts were paying at the start of these months.",
      missingBase: false,
    };
  }
  const totalLost = started.reduce((sum, month) => sum + month.lostAccounts, 0);
  const ratePercent = Math.round((totalLost / totalBase) * 1000) / 10;
  return {
    ratePercent,
    line: `${formatChurnRate(ratePercent)} (${totalLost} of ${totalBase} paying accounts over the last 6 months)`,
    missingBase: false,
  };
}
