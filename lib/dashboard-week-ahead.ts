import { addDays } from "@/lib/booking";

export const WEEK_AHEAD_LIMIT = 5;
export const WEEK_AHEAD_DAYS = 7;

export const WEEK_AHEAD = {
  title: "Your week ahead",
  description: "What is due in the next seven days.",
  empty: "Nothing is due this week.",
  emptyLine: "Set a task from a contact.",
  more: (count: number) => `${count} more this week.`,
  today: "Today",
  tomorrow: "Tomorrow",
  dueDay: (weekday: string) => `Due ${weekday}`,
  dueNext: (weekday: string) => `Due next ${weekday}`,
  infoTitle: "Your week ahead",
  infoBody:
    "Open tasks due from today through the next seven days, sorted by due day. Staff see the tasks they own. Each line opens the task.",
} as const;

export type WeekAheadTask = {
  id: string;
  title: string;
  due_date: string;
};

export type WeekAheadRow = {
  id: string;
  title: string;
  dueWords: string;
  href: string;
};

export type WeekAheadModel = {
  rows: WeekAheadRow[];
  moreLine: string | null;
};

function dayStart(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function weekdayName(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00.000Z`));
}

/** Plain day words for a task due within the week range. */
export function weekAheadDayWords(today: string, dueDate: string): string {
  const days = Math.round((dayStart(dueDate) - dayStart(today)) / 86_400_000);
  if (!Number.isFinite(days)) return dueDate;
  if (days === 0) return WEEK_AHEAD.today;
  if (days === 1) return WEEK_AHEAD.tomorrow;
  const weekday = weekdayName(dueDate);
  if (days >= 5) return WEEK_AHEAD.dueNext(weekday);
  return WEEK_AHEAD.dueDay(weekday);
}

/** The next seven days of open tasks, at most five rows, with the rest count. */
export function weekAheadModel(
  tasks: ReadonlyArray<WeekAheadTask>,
  today: string,
  limit = WEEK_AHEAD_LIMIT,
): WeekAheadModel {
  const end = addDays(today, WEEK_AHEAD_DAYS);
  const inWeek = tasks
    .filter((task) => task.due_date >= today && task.due_date <= end)
    .toSorted((left, right) => left.due_date.localeCompare(right.due_date));
  const visible = inWeek.slice(0, Math.max(0, Math.trunc(limit)));
  const rest = inWeek.length - visible.length;
  return {
    rows: visible.map((task) => ({
      id: task.id,
      title: task.title,
      dueWords: weekAheadDayWords(today, task.due_date),
      href: `/tasks/${task.id}`,
    })),
    moreLine: rest > 0 ? WEEK_AHEAD.more(rest) : null,
  };
}
