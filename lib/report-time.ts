import { TIME_COPY, isValidDateString, weekStartDate } from "@/lib/time-entries";

export const REPORT_TIME_PAGE_SIZE = 25;
export const REPORT_TIME_MAX_ROWS = 500;

export const REPORT_TIME_RANGES = [
  { key: "this_week", label: "This week" },
  { key: "last_month", label: "Last month" },
  { key: "custom", label: "Custom dates" },
] as const;

export type ReportTimeRangeKey = (typeof REPORT_TIME_RANGES)[number]["key"];

export const REPORT_TIME_COPY = {
  tab: "Time",
  title: "Time",
  description: "Logged hours by project and by person in the range you pick.",
  totalHours: "Total hours",
  peopleWithHours: "People with hours",
  projectsWithHours: "Projects with hours",
  byProject: "By project",
  byPerson: "By person",
  empty: "No time in this range.",
  emptyHint: "Change the dates or pick another range to see other logged hours.",
  rangeLabel: "Time report range",
  customFrom: "Start date",
  customTo: "End date",
  apply: "Apply",
} as const;

export type ReportTimeRange = {
  key: ReportTimeRangeKey;
  from: string;
  to: string;
};

export type ReportTimeProjectRow = {
  id: string;
  name: string;
  href: string;
  totalMinutes: number;
  peopleCount: number;
};

export type ReportTimePersonRow = {
  id: string | null;
  key: string;
  name: string;
  totalMinutes: number;
  projectCount: number;
};

export type ReportTimeData = {
  range: ReportTimeRange;
  totalMinutes: number;
  peopleCount: number;
  projectsCount: number;
  projects: ReportTimeProjectRow[];
  people: ReportTimePersonRow[];
  projectsHasMore: boolean;
  peopleHasMore: boolean;
};

type RawProjectTime = {
  id?: unknown;
  name?: unknown;
  minutes?: unknown;
  people?: unknown;
};

type RawPersonTime = {
  id?: unknown;
  name?: unknown;
  minutes?: unknown;
  projects?: unknown;
};

type RawReportTime = {
  totalMinutes?: unknown;
  peopleCount?: unknown;
  projectsCount?: unknown;
  projects?: unknown;
  people?: unknown;
};

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * This week is Monday through today in the business date. Last month is the
 * whole previous calendar month. A custom range keeps both dates inclusive.
 */
export function reportTimeRange(
  key: ReportTimeRangeKey,
  today: string,
  custom?: { from?: string | null; to?: string | null },
): ReportTimeRange {
  const safeToday = isValidDateString(today) ? today : "1970-01-01";
  if (key === "last_month") {
    const year = Number(safeToday.slice(0, 4));
    const month = Number(safeToday.slice(5, 7));
    const first = new Date(Date.UTC(year, month - 2, 1));
    const last = new Date(Date.UTC(year, month - 1, 0));
    return { key, from: isoDate(first), to: isoDate(last) };
  }
  if (key === "custom") {
    const from = isValidDateString(custom?.from ?? "") ? (custom?.from as string) : safeToday;
    const to = isValidDateString(custom?.to ?? "") ? (custom?.to as string) : safeToday;
    return from <= to ? { key, from, to } : { key, from: to, to: from };
  }
  return { key: "this_week", from: weekStartDate(safeToday), to: safeToday };
}

function longDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export function formatReportTimeDates(range: ReportTimeRange): string {
  return `${longDate(range.from)} to ${longDate(range.to)}`;
}

export function reportTimeLimit(raw: string | undefined): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= REPORT_TIME_PAGE_SIZE) return REPORT_TIME_PAGE_SIZE;
  return Math.min(
    REPORT_TIME_MAX_ROWS,
    Math.max(
      REPORT_TIME_PAGE_SIZE,
      Math.ceil(value / REPORT_TIME_PAGE_SIZE) * REPORT_TIME_PAGE_SIZE,
    ),
  );
}

export function reportTimeHref(options: {
  rangeSlug: string;
  range: ReportTimeRangeKey;
  from?: string;
  to?: string;
  projectLimit?: number;
  personLimit?: number;
}): string {
  const query = new URLSearchParams();
  query.set("range", options.rangeSlug);
  query.set("view", "time");
  query.set("time", options.range);
  if (options.range === "custom") {
    if (options.from) query.set("from", options.from);
    if (options.to) query.set("to", options.to);
  }
  if (options.projectLimit && options.projectLimit > REPORT_TIME_PAGE_SIZE) {
    query.set("showProjects", String(options.projectLimit));
  }
  if (options.personLimit && options.personLimit > REPORT_TIME_PAGE_SIZE) {
    query.set("showPeople", String(options.personLimit));
  }
  return `/reports?${query.toString()}`;
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function whole(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function mapProjects(raw: unknown): ReportTimeProjectRow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((item): ReportTimeProjectRow[] => {
      const row = record(item) as RawProjectTime | null;
      if (!row) return [];
      const id = typeof row.id === "string" ? row.id : null;
      const name = typeof row.name === "string" ? row.name.trim() : "";
      const totalMinutes = whole(row.minutes);
      if (!id || !name || totalMinutes === 0) return [];
      return [
        {
          id,
          name,
          href: `/projects/${id}`,
          totalMinutes,
          peopleCount: whole(row.people),
        },
      ];
    })
    .sort(
      (left, right) =>
        right.totalMinutes - left.totalMinutes ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id),
    );
}

function mapPeople(raw: unknown): ReportTimePersonRow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((item): ReportTimePersonRow[] => {
      const row = record(item) as RawPersonTime | null;
      if (!row) return [];
      const id = typeof row.id === "string" ? row.id : null;
      const name =
        typeof row.name === "string" && row.name.trim() ? row.name.trim() : TIME_COPY.formerMember;
      const totalMinutes = whole(row.minutes);
      if (totalMinutes === 0) return [];
      return [
        {
          id,
          key: id ?? "former",
          name,
          totalMinutes,
          projectCount: whole(row.projects),
        },
      ];
    })
    .sort(
      (left, right) =>
        right.totalMinutes - left.totalMinutes ||
        left.name.localeCompare(right.name) ||
        left.key.localeCompare(right.key),
    );
}

export function mapReportTime(raw: unknown, range: ReportTimeRange): ReportTimeData {
  const data = record(raw) ?? {};
  const projectRows = mapProjects(data.projects);
  const personRows = mapPeople(data.people);
  const projectsCount = whole(data.projectsCount);
  const peopleCount = whole(data.peopleCount);
  return {
    range,
    totalMinutes: whole(data.totalMinutes),
    peopleCount,
    projectsCount,
    projects: projectRows,
    people: personRows,
    projectsHasMore: projectsCount > projectRows.length,
    peopleHasMore: peopleCount > personRows.length,
  };
}

export function reportTimeCountWords(count: number, singular: string, plural: string): string {
  const safe = Math.max(0, Math.round(count));
  return `${safe.toLocaleString("en-US")} ${safe === 1 ? singular : plural}`;
}
