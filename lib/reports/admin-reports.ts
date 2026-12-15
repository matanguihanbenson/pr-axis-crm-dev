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

export type AdminReportPeriodTotals = {
  paid: Record<string, number>;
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
  months: Array<{ key: string; paid: Record<string, number> }>;
};

export type AdminReportPlanPrices = Record<
  "starter" | "crm_system" | "full_automate",
  { priceCents: number | null; pricePhpCentavos: number | null }
>;

export type AdminReportData = {
  range: AdminReportRange;
  totals: AdminReportTotals;
  prices: AdminReportPlanPrices;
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
