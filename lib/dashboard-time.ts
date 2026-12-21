import { addCalendarDays, formatHours, weekStartDate } from "@/lib/time-entries";

export const DASHBOARD_WEEK_COPY = {
  title: "Your week",
  ownHours: "Your hours",
  teamHours: "Everyone's hours",
  projects: "Top projects this week",
  noTime: "No time logged this week.",
  seeTime: "See the time",
  startTimer: "Start a timer",
  showRest: "Show the rest",
  comparedToLastMonth: "vs last month's same week",
  sameAsLastMonth: "Same as last month's same week",
  infoTitle: "Your week",
  infoBody:
    "Hours you logged this week, Monday to today, and the projects with the most hours. A running timer counts when it stops.",
} as const;

export type DashboardWeekProject = {
  id: string;
  name: string;
  minutes: number;
};

export type DashboardWeekData = {
  ownMinutes: number;
  teamMinutes: number | null;
  previousOwnMinutes: number | null;
  projects: DashboardWeekProject[];
};

export type DashboardWeekRange = {
  start: string;
  end: string;
};

export function dashboardWeekRange(today: string): DashboardWeekRange {
  return { start: weekStartDate(today), end: today };
}

/** Same weekday span four weeks back, so the month comparison keeps whole days. */
export function previousMonthWeekRange(today: string): DashboardWeekRange {
  return {
    start: addCalendarDays(weekStartDate(today), -28),
    end: addCalendarDays(today, -28),
  };
}

export function weekComparisonWords(
  currentMinutes: number,
  previousMinutes: number | null,
): string | null {
  if (previousMinutes === null) return null;
  const change = currentMinutes - previousMinutes;
  if (change === 0) return DASHBOARD_WEEK_COPY.sameAsLastMonth;
  const sign = change > 0 ? "+" : "-";
  return `${sign}${formatHours(Math.abs(change))} ${DASHBOARD_WEEK_COPY.comparedToLastMonth}`;
}

function wholeMinutes(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
}

function optionalMinutes(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return wholeMinutes(value);
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function mapDashboardWeek(
  raw: unknown,
  role: string,
): DashboardWeekData {
  const data = record(raw) ?? {};
  const projects = Array.isArray(data.projects)
    ? data.projects.flatMap((item): DashboardWeekProject[] => {
        const row = record(item);
        if (!row) return [];
        const id = typeof row.id === "string" ? row.id : null;
        const name = typeof row.name === "string" ? row.name.trim() : "";
        const minutes = wholeMinutes(row.minutes);
        if (!id || !name || minutes === 0) return [];
        return [{ id, name, minutes }];
      })
    : [];
  projects.sort(
    (left, right) =>
      right.minutes - left.minutes ||
      left.name.localeCompare(right.name) ||
      left.id.localeCompare(right.id),
  );
  return {
    ownMinutes: wholeMinutes(data.own_minutes),
    teamMinutes: role === "client_admin" ? optionalMinutes(data.team_minutes) : null,
    previousOwnMinutes: optionalMinutes(data.previous_own_minutes),
    projects,
  };
}
