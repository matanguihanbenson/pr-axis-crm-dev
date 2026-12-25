import { reportTimeCountWords } from "@/lib/report-time";
import { formatHours, isValidDateString, weekStartDate } from "@/lib/time-entries";
import { formatMoney } from "@/lib/utils/money";
import type { JobProfit } from "@/lib/projects";

/** The plain lines the Projects list shows when a strip filter has no rows. */
export const PROJECT_LIST_EMPTY = {
  active: "No projects are in progress.",
  "hours-week": "No time tracked this week.",
  "profit-month": "No job profit this month.",
  "over-estimate": "No project is over its estimate.",
} as const;

export const PROJECT_STRIP = [
  { key: "active", label: "Active" },
  { key: "hours-week", label: "Hours this week" },
  { key: "profit-month", label: "Job profit this month" },
  { key: "over-estimate", label: "Over estimate" },
] as const;

export type ProjectStripFilter = (typeof PROJECT_STRIP)[number]["key"];

export const PROJECT_STRIP_FILTERS = [
  "active",
  "hours-week",
  "profit-month",
  "over-estimate",
] as const;

export function isProjectStripFilter(value: unknown): value is ProjectStripFilter {
  return typeof value === "string" && (PROJECT_STRIP_FILTERS as readonly string[]).includes(value);
}

export function projectStripLabel(filter: ProjectStripFilter): string {
  return PROJECT_STRIP.find((entry) => entry.key === filter)?.label ?? "";
}

export function projectStripEmptyLine(filter: ProjectStripFilter): string {
  return PROJECT_LIST_EMPTY[filter];
}

export function projectCountWords(count: number): string {
  return count === 1 ? "1 project" : `${count} projects`;
}

export function projectPeopleWords(count: number): string {
  return `${reportTimeCountWords(count, "person", "people")} tracked`;
}

/** The current month and its date bounds from the business's own day. */
export function projectStripMonths(today: string): {
  thisMonth: string;
  thisMonthStart: string;
  nextMonthStart: string;
} {
  const safe = isValidDateString(today) ? today : "1970-01-01";
  const thisMonth = safe.slice(0, 7);
  const year = Number(thisMonth.slice(0, 4));
  const monthNumber = Number(thisMonth.slice(5, 7));
  const nextMonth =
    monthNumber === 12
      ? `${year + 1}-01`
      : `${year}-${String(monthNumber + 1).padStart(2, "0")}`;
  return {
    thisMonth,
    thisMonthStart: `${thisMonth}-01`,
    nextMonthStart: `${nextMonth}-01`,
  };
}

/** A project belongs to this month when its start date falls in the month. */
export function projectInMonth(startDate: string | null | undefined, today: string): boolean {
  if (!startDate) return false;
  const months = projectStripMonths(today);
  return startDate >= months.thisMonthStart && startDate < months.nextMonthStart;
}

/** Tracked hours count over the estimate only when the project has one. */
export function isOverEstimate(
  trackedMinutes: number,
  estimatedMinutes: number | null | undefined,
): boolean {
  return estimatedMinutes != null && Number.isFinite(trackedMinutes) && trackedMinutes > estimatedMinutes;
}

export function projectStripWeek(today: string): { from: string; to: string } {
  return { from: weekStartDate(today), to: today };
}

export function projectOverEstimateCount(
  projects: ReadonlyArray<{ trackedMinutes: number; estimatedMinutes: number | null }>,
): number {
  return projects.filter((project) => isOverEstimate(project.trackedMinutes, project.estimatedMinutes))
    .length;
}

export function projectMonthProfitCents(
  projects: ReadonlyArray<{ startDate: string | null; leftCents: number }>,
  today: string,
): number {
  return projects
    .filter((project) => projectInMonth(project.startDate, today))
    .reduce((sum, project) => sum + (Number.isFinite(project.leftCents) ? project.leftCents : 0), 0);
}

export type ProjectStripSummary = {
  activeCount: number;
  weekMinutes: number;
  weekPeopleCount: number;
  monthProfitCents: number;
  overEstimateCount: number;
};

export function projectStripSummary({
  activeCount,
  weekMinutes,
  weekPeopleCount,
  monthProfitCents,
  overEstimateCount,
}: ProjectStripSummary): ProjectStripSummary {
  return {
    activeCount: Math.max(0, activeCount),
    weekMinutes: Math.max(0, weekMinutes),
    weekPeopleCount: Math.max(0, weekPeopleCount),
    monthProfitCents,
    overEstimateCount: Math.max(0, overEstimateCount),
  };
}

/** The quiet over-estimate line, or null when the project has no estimate or is under it. */
export function projectEstimateLine(
  trackedMinutes: number,
  estimatedMinutes: number | null | undefined,
): string | null {
  if (!isOverEstimate(trackedMinutes, estimatedMinutes ?? null)) return null;
  return `Over estimate: ${formatHours(trackedMinutes)} tracked of ${formatHours(estimatedMinutes ?? 0)} estimated.`;
}

/** The quiet Job profit line, or null when the project has no money records. */
export function projectProfitLine(
  profit: JobProfit | null | undefined,
  currency: string | null,
): string | null {
  if (!profit) return null;
  const hasMoney =
    profit.invoicedCents !== 0 ||
    profit.paidCents !== 0 ||
    profit.costsCents !== 0 ||
    profit.otherCosts.length > 0;
  if (!hasMoney) return null;
  return `Job profit: ${formatMoney(profit.leftCents / 100, currency)}`;
}

export type ProjectRowFacts = {
  overEstimate: string | null;
  jobProfit: string | null;
};

export function projectRowFacts({
  totalMinutes,
  estimatedMinutes,
  profit,
  currency,
}: {
  totalMinutes: number;
  estimatedMinutes: number | null;
  profit: JobProfit | null | undefined;
  currency: string | null;
}): ProjectRowFacts {
  return {
    overEstimate: projectEstimateLine(totalMinutes, estimatedMinutes),
    jobProfit: projectProfitLine(profit, currency),
  };
}

export function projectListHref({
  filter,
  stage,
  page,
  search,
}: {
  filter?: string | null;
  stage?: string | null;
  page?: number;
  search?: string | null;
}): string {
  const params = new URLSearchParams();
  if (stage && stage !== "all") params.set("stage", stage);
  if (filter && filter !== "all") params.set("filter", filter);
  if (search) params.set("q", search);
  if (page && page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/projects?${text}` : "/projects";
}

/** A strip press filters the list; a second press on the active filter clears it. */
export function projectStripHref({
  filter,
  active,
}: {
  filter: ProjectStripFilter;
  active: boolean;
}): string {
  return projectListHref({ filter: active ? undefined : filter });
}
