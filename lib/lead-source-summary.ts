import { addDays, zonedTimeToUtc } from "@/lib/booking";
import { sourceBucket } from "@/lib/db/leads-content";
import { isValidDateString } from "@/lib/time-entries";
import { sourceLabel } from "@/lib/utils/format";

export const LEAD_SOURCE_STRIP_TITLE = "Where your leads come from";
export const LEAD_SOURCE_EMPTY = "No leads in this period.";
export const LEAD_SOURCE_PAGE_SIZE = 5;

/** The one link row Reports shows to this block, so Reports keeps one table. */
export const LEAD_SOURCE_REPORTS_LINK = {
  title: "Leads by source",
  line: "Leads, wins and the money they won, for the last 7, 30 or 90 days, show on the Leads page.",
  href: "/leads?period=90d",
} as const;
export const LEAD_SOURCE_MAX_ROWS = 50;

export const LEAD_SOURCE_PERIODS = [
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
  { key: "all", label: "All time", days: null },
] as const;

export type LeadSourcePeriod = (typeof LEAD_SOURCE_PERIODS)[number]["key"];
export const LEAD_SOURCE_DEFAULT_PERIOD: LeadSourcePeriod = "30d";

export const LEAD_SOURCE_COPY = {
  wonMoney: "Won money",
  periodLabel: "Lead source period",
  leadsIn: "Leads in",
  won: "Won",
  bestSource: "Best source",
  averageDays: "Average days to win",
  tableCaption: "Leads by source",
  source: "Source",
  leads: "Leads",
  wonColumn: "Won",
  winRate: "Win rate",
  showMore: "Show more",
  noLeads: "No leads",
  noWins: "No wins in this period.",
  noEarlier: "No earlier period to compare.",
  none: "None",
} as const;

export type LeadSourceWindow = {
  period: LeadSourcePeriod;
  periodLabel: string;
  days: number | null;
  startIso: string;
  endIso: string;
  previousStartIso: string;
  previousEndIso: string;
  compareLabel: string | null;
};

type Numeric = number | string | null | undefined;

export type LeadSourceRawRow = {
  source?: string | null;
  label?: string | null;
  leads?: Numeric;
  won?: Numeric;
  /** Money won on the won deals of this source, in cents. */
  wonCents?: Numeric;
  wonDaysTotal?: Numeric;
};

export type LeadSourceRawSummary = {
  leads?: Numeric;
  previousLeads?: Numeric;
  won?: Numeric;
  wonDaysTotal?: Numeric;
  sources?: LeadSourceRawRow[] | null;
};

export type LeadSourceTableRow = {
  key: string;
  label: string;
  leads: number;
  won: number;
  /** Money won on this source's won deals, in cents. Always a number: 0 shows as $0.00. */
  wonCents: number;
  winRatePercent: number | null;
};

export type LeadSourceSummary = {
  period: LeadSourcePeriod;
  periodLabel: string;
  window: LeadSourceWindow;
  isEmpty: boolean;
  leads: number;
  changeLine: string | null;
  won: number;
  winRateLine: string;
  bestSourceValue: string;
  bestSourceDetail: string | null;
  averageDaysValue: string;
  rows: LeadSourceTableRow[];
  totalsLine: string;
  /** Money won in the period, in cents, or null when none was won. */
  wonCentsTotal: number | null;
};

export function parseLeadSourcePeriod(value: string | undefined | null): LeadSourcePeriod {
  return LEAD_SOURCE_PERIODS.find((period) => period.key === value)?.key ?? LEAD_SOURCE_DEFAULT_PERIOD;
}

export function leadSourcePeriodDays(period: LeadSourcePeriod): number | null {
  return LEAD_SOURCE_PERIODS.find((entry) => entry.key === period)?.days ?? null;
}

export function leadSourcePeriodLabel(period: LeadSourcePeriod): string {
  return LEAD_SOURCE_PERIODS.find((entry) => entry.key === period)?.label ?? LEAD_SOURCE_DEFAULT_PERIOD;
}

/**
 * Calendar-day window in the business timezone. The current period includes
 * today and the N days before it; the comparison is the N days before that.
 */
export function leadSourceWindow(
  period: LeadSourcePeriod,
  today: string,
  timeZone: string,
): LeadSourceWindow {
  const safeToday = isValidDateString(today) ? today : "1970-01-01";
  const end = zonedTimeToUtc(addDays(safeToday, 1), "00:00", timeZone);
  const days = leadSourcePeriodDays(period);
  const label = leadSourcePeriodLabel(period);
  if (days === null) {
    return {
      period,
      periodLabel: label,
      days: null,
      startIso: "1970-01-01T00:00:00.000Z",
      endIso: end.toISOString(),
      previousStartIso: "1970-01-01T00:00:00.000Z",
      previousEndIso: "1970-01-01T00:00:00.000Z",
      compareLabel: null,
    };
  }
  const startDate = addDays(safeToday, -(days - 1));
  const previousStartDate = addDays(safeToday, -(days * 2 - 1));
  const startIso = zonedTimeToUtc(startDate, "00:00", timeZone).toISOString();
  return {
    period,
    periodLabel: label,
    days,
    startIso,
    endIso: end.toISOString(),
    previousStartIso: zonedTimeToUtc(previousStartDate, "00:00", timeZone).toISOString(),
    previousEndIso: startIso,
    compareLabel: `the ${days} days before`,
  };
}

function whole(value: Numeric): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

/** Money in cents, and never negative. */
function money(value: Numeric): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function countText(count: number): string {
  return count.toLocaleString("en-US");
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${countText(count)} ${many}`;
}

/** The bucket a stored source belongs to, so money and leads merge the same way. */
export function leadSourceBucketKey(source: string | null | undefined): string {
  return bucketFor({ source: source ?? null }).key;
}

function bucketFor(row: LeadSourceRawRow): { key: string; label: string; order: number } {
  const raw = (row.source ?? "").trim();
  if (!raw || raw === "manual" || raw === "hand") {
    return { key: "hand", label: sourceBucket("manual").label, order: 6 };
  }
  const bucket = sourceBucket(raw);
  if (bucket.key !== "hand") {
    const order = ["booking", "message", "form", "phone", "import"].indexOf(bucket.key);
    return { key: bucket.key, label: bucket.label, order: order < 0 ? 99 : order };
  }
  return {
    key: `source:${raw}`,
    label: row.label?.trim() || sourceLabel(raw),
    order: 20,
  };
}

function changeLine(current: number, previous: number, window: LeadSourceWindow): string {
  if (!window.compareLabel) return LEAD_SOURCE_COPY.noEarlier;
  const diff = current - previous;
  if (diff === 0) return `Same as ${window.compareLabel}`;
  const amount = countText(Math.abs(diff));
  return diff > 0
    ? `${amount} more than ${window.compareLabel}`
    : `${amount} fewer than ${window.compareLabel}`;
}

function averageDaysValue(won: number, daysTotal: number): string {
  if (won <= 0 || !Number.isFinite(daysTotal)) return LEAD_SOURCE_COPY.none;
  const days = Math.max(0, Math.round(daysTotal / won));
  return days === 1 ? "1 day" : `${days} days`;
}

function bestSource(rows: LeadSourceTableRow[]): { value: string; detail: string | null } {
  const topWon = rows.reduce((max, row) => Math.max(max, row.won), 0);
  if (topWon === 0) {
    return { value: LEAD_SOURCE_COPY.none, detail: LEAD_SOURCE_COPY.noWins };
  }
  const winners = rows.filter((row) => row.won === topWon);
  const names = winners.map((row) => row.label);
  const value =
    names.length <= 2
      ? names.join(" and ")
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const detail =
    winners.length > 1
      ? `${plural(topWon, "win", "wins")} each`
      : plural(topWon, "win", "wins");
  return { value, detail };
}

function winRatePercent(won: number, leads: number): number | null {
  if (leads <= 0) return null;
  return Math.round((won / leads) * 100);
}

/** Turns the grouped database answer into the four tiles and the source rows. */
export function buildLeadSourceSummary(
  period: LeadSourcePeriod,
  window: LeadSourceWindow,
  raw: LeadSourceRawSummary,
): LeadSourceSummary {
  const merged = new Map<string, LeadSourceTableRow & { order: number }>();
  for (const row of raw.sources ?? []) {
    const leads = whole(row.leads);
    const won = whole(row.won);
    const wonCents = money(row.wonCents);
    if (leads === 0 && won === 0 && wonCents === 0) continue;
    const bucket = bucketFor(row);
    const existing = merged.get(bucket.key);
    if (existing) {
      existing.leads += leads;
      existing.won += won;
      existing.wonCents += wonCents;
    } else {
      merged.set(bucket.key, {
        key: bucket.key,
        label: bucket.label,
        leads,
        won,
        wonCents,
        winRatePercent: null,
        order: bucket.order,
      });
    }
  }
  const rows = [...merged.values()]
    .sort(
      (left, right) =>
        right.wonCents - left.wonCents ||
        right.leads - left.leads ||
        left.order - right.order ||
        left.label.localeCompare(right.label),
    )
    .map((row) => ({
      key: row.key,
      label: row.label,
      leads: row.leads,
      won: row.won,
      wonCents: row.wonCents,
      winRatePercent: winRatePercent(row.won, row.leads),
    }));

  const leads = whole(raw.leads);
  const won = whole(raw.won);
  const percent = winRatePercent(won, leads);
  const best = bestSource(rows);
  const isEmpty = leads === 0;
  const wonCentsTotal = rows.reduce((sum, row) => sum + row.wonCents, 0);

  return {
    period,
    periodLabel: window.periodLabel,
    window,
    isEmpty,
    leads,
    changeLine: changeLine(leads, whole(raw.previousLeads), window),
    won,
    winRateLine: percent === null ? LEAD_SOURCE_EMPTY : `${won} of ${leads}, ${percent}%`,
    bestSourceValue: best.value,
    bestSourceDetail: best.detail,
    averageDaysValue: averageDaysValue(won, Number(raw.wonDaysTotal ?? 0)),
    rows,
    totalsLine: `Total: ${plural(leads, "lead", "leads")}, ${won} won, ${percent ?? 0}% win rate.`,
    wonCentsTotal: wonCentsTotal > 0 ? wonCentsTotal : null,
  };
}

export function leadSourceShowLimit(raw: string | undefined | null): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= LEAD_SOURCE_PAGE_SIZE) return LEAD_SOURCE_PAGE_SIZE;
  return Math.min(
    LEAD_SOURCE_MAX_ROWS,
    Math.max(LEAD_SOURCE_PAGE_SIZE, Math.ceil(parsed / LEAD_SOURCE_PAGE_SIZE) * LEAD_SOURCE_PAGE_SIZE),
  );
}

export function leadSourceHref({
  period,
  tab,
  page,
  search,
  source,
  show,
}: {
  period?: LeadSourcePeriod;
  tab?: string | null;
  page?: number;
  search?: string;
  source?: string;
  show?: number;
}): string {
  const params = new URLSearchParams();
  if (tab && tab !== "all") params.set("tab", tab);
  if (page && page > 1) params.set("page", String(page));
  if (search?.trim()) params.set("q", search.trim());
  if (source) params.set("source", source);
  if (period && period !== LEAD_SOURCE_DEFAULT_PERIOD) params.set("period", period);
  if (show && show > LEAD_SOURCE_PAGE_SIZE) {
    params.set(
      "show",
      String(
        Math.min(
          LEAD_SOURCE_MAX_ROWS,
          Math.max(LEAD_SOURCE_PAGE_SIZE, Math.ceil(show / LEAD_SOURCE_PAGE_SIZE) * LEAD_SOURCE_PAGE_SIZE),
        ),
      ),
    );
  }
  const query = params.toString();
  return query ? `/leads?${query}` : "/leads";
}
