const DAY_MS = 24 * 60 * 60 * 1000;

export type FollowUpGroupKey = "overdue" | "today" | "week" | "later" | "none";

export const FOLLOW_UP_GROUPS: ReadonlyArray<{ key: FollowUpGroupKey; label: string }> = [
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "later", label: "Later" },
  { key: "none", label: "No due date" },
];

/** The last day that still counts as "this week": today plus six days. */
export const FOLLOW_UP_WEEK_DAYS = 6;

export const FOLLOW_UP_EMPTY = {
  page: "No follow-ups yet.",
  pageHint: "A task with a due day shows here until it is done.",
  filter: "No follow-up matches this search and owner.",
  group: "Nothing here.",
} as const;

export const FOLLOW_UP_SUMMARY = {
  open: (open: number, overdue: number) => `${open} open, ${overdue} overdue.`,
} as const;

function atUtc(date: string): number {
  return Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
}

function toDate(value: number): string {
  return new Date(value).toISOString().slice(0, 10);
}

/** Whole days from today to the due day. A negative number is late. */
export function followUpDays(today: string, due: string): number {
  return Math.round((atUtc(due) - atUtc(today)) / DAY_MS);
}

export function addFollowUpDays(date: string, days: number): string {
  return toDate(atUtc(date) + days * DAY_MS);
}

export function followUpGroup(due: string | null, today: string): FollowUpGroupKey {
  if (!due) return "none";
  const days = followUpDays(today, due);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= FOLLOW_UP_WEEK_DAYS) return "week";
  return "later";
}

/** "3 days late", "Today", "Fri 26 Dec", "No due date". */
export function followUpDueWords(due: string | null, today: string): string {
  if (!due) return "No due date";
  const days = followUpDays(today, due);
  if (days === 0) return "Today";
  if (days < 0) {
    const late = Math.abs(days);
    return late === 1 ? "1 day late" : `${late} days late`;
  }
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${due}T00:00:00Z`));
}

export function groupFollowUps<T extends { due_date: string | null }>(
  rows: readonly T[],
  today: string,
): Record<FollowUpGroupKey, T[]> {
  const groups: Record<FollowUpGroupKey, T[]> = {
    overdue: [],
    today: [],
    week: [],
    later: [],
    none: [],
  };
  for (const row of rows) groups[followUpGroup(row.due_date, today)].push(row);
  return groups;
}

/** The page address keeps the owner, the due filter and the search, and drops the empty ones. */
export function followUpHref({
  q,
  owner,
  due,
}: {
  q?: string | null;
  owner?: "me" | null;
  due?: "today" | null;
}): string {
  const search = new URLSearchParams();
  if (q?.trim()) search.set("q", q.trim());
  if (owner === "me") search.set("owner", "me");
  if (due === "today") search.set("due", "today");
  const query = search.toString();
  return query ? `/follow-ups?${query}` : "/follow-ups";
}
