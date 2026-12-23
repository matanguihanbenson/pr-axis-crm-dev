/**
 * Pure tracked-time rules. No database call lives here, so the server action,
 * the client dialog and the tests share the same words and arithmetic.
 */

export const TIME_MIN_MINUTES = 1;
export const TIME_MAX_MINUTES = 1440;
export const TIME_PAGE_SIZE = 20;
export const TIME_NOTE_MAX = 500;

export const TIME_REFUSED = {
  durationEmpty: "Type the time, like 1h 30m, 90m or 1.5h.",
  durationFormat: "Type the time, like 1h 30m, 90m or 1.5h.",
  durationRange: "Use a time from 1 minute to 24 hours.",
  date: "Choose a valid date.",
  target: "Choose a project or a task for this time.",
  project: "That project is not in this business.",
  task: "That task is not in this business.",
  taskProject: "That task is not in this project.",
  contact: "That person is not in this business.",
  company: "That company is not in this business.",
  entry: "That time entry is not in this business.",
  ownDelete: "You can only delete your own time entry.",
  ownTimer: "You can only stop your own timer.",
  runningEdit: "A running timer cannot be edited. Stop it first.",
  alreadyStopped: "That timer is already stopped.",
  alreadyTimingThis: "You are already timing this task.",
  oneTimerRace: "You are already timing another task. Stop it and start this one?",
  note: "Keep the note to one line of 500 characters or less.",
  member: "Select an active member of this business.",
} as const;

export const TIME_COPY = {
  title: "Time",
  logTime: "Log time",
  totalLogged: "Total logged",
  thisWeek: "This week",
  showMore: "Show more",
  loadingMore: "Loading more...",
  duration: "Duration",
  durationHint: "Like 1h 30m, 90m or 1.5h.",
  date: "Date",
  note: "Note",
  notePlaceholder: "What did you work on?",
  save: "Save",
  saving: "Saving",
  start: "Start",
  starting: "Starting",
  stop: "Stop",
  stopping: "Stopping",
  loggingToast: "Logging the time...",
  loggedToast: "Time logged",
  timerStarted: "Timer started",
  timerStopped: "Timer stopped",
  entryDeleted: "Time entry deleted",
  emptyEntries: "No time logged on this project yet.",
  noTask: "No task",
  noNote: "No note",
  formerMember: "Former member",
  deleteEntry: "Delete time entry",
  confirmDeleteTitle: "Delete this time entry?",
  confirmDeleteLabel: "Delete entry",
  confirmStartTitle: "Start this timer?",
  confirmStartLabel: "Stop and start",
} as const;

export type RunningTimer = {
  id: string;
  taskId: string | null;
  taskTitle: string | null;
  startedAt: string;
};

export type TimeEntryRow = {
  id: string;
  minutes: number;
  spentOn: string;
  note: string | null;
  createdBy: string | null;
  creatorLabel: string;
  taskId: string | null;
  taskTitle: string | null;
};

export type ProjectTimeData = {
  totalMinutes: number;
  weekMinutes: number;
  hasMore: boolean;
  entries: TimeEntryRow[];
  running: RunningTimer | null;
};

export type TaskTimeData = {
  totalMinutes: number;
  running: RunningTimer | null;
};

export function emptyProjectTime(): ProjectTimeData {
  return { totalMinutes: 0, weekMinutes: 0, hasMore: false, entries: [], running: null };
}

export function emptyTaskTime(): TaskTimeData {
  return { totalMinutes: 0, running: null };
}

type DurationResult =
  | { ok: true; minutes: number }
  | { ok: false; error: string };

/** Whole minutes from 1 to 1440. "1h 30m", "90m" and "1.5h" all become 90. */
export function parseDuration(input: string): DurationResult {
  const text = input.trim().toLowerCase();
  if (!text) return { ok: false, error: TIME_REFUSED.durationEmpty };

  let minutes: number | null = null;
  const hoursMinutes = /^(\d+(?:\.\d+)?)\s*h(?:\s*(\d+)\s*m)?$/.exec(text);
  const minutesOnly = /^(\d+)\s*m$/.exec(text);

  if (hoursMinutes) {
    const hours = Number(hoursMinutes[1]);
    const rest = hoursMinutes[2] ? Number(hoursMinutes[2]) : 0;
    const raw = hours * 60 + rest;
    if (Number.isFinite(raw) && Number.isInteger(raw)) minutes = raw;
    else if (Number.isFinite(raw)) {
      const rounded = Math.round(raw);
      if (Math.abs(raw - rounded) < 1e-6) minutes = rounded;
    }
  } else if (minutesOnly) {
    minutes = Number(minutesOnly[1]);
  }

  if (minutes === null || !Number.isFinite(minutes)) {
    return { ok: false, error: TIME_REFUSED.durationFormat };
  }
  if (!Number.isInteger(minutes) || minutes < TIME_MIN_MINUTES || minutes > TIME_MAX_MINUTES) {
    return { ok: false, error: TIME_REFUSED.durationRange };
  }
  return { ok: true, minutes };
}

export function parseWholeMinutes(value: number): DurationResult {
  if (!Number.isInteger(value) || value < TIME_MIN_MINUTES || value > TIME_MAX_MINUTES) {
    return { ok: false, error: TIME_REFUSED.durationRange };
  }
  return { ok: true, minutes: value };
}

/** "1h 30m", "90m", "1h" or "24h". */
export function formatDuration(minutes: number): string {
  const safe = Number.isFinite(minutes) ? Math.max(0, Math.round(minutes)) : 0;
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  if (hours > 0 && rest > 0) return `${hours}h ${rest}m`;
  if (hours > 0) return `${hours}h`;
  return `${rest}m`;
}

/** Hours to one decimal, as the project Time block and task panel show it. */
export function formatHours(minutes: number): string {
  const safe = Number.isFinite(minutes) ? Math.max(0, minutes) : 0;
  return `${(safe / 60).toFixed(1)} h`;
}

export function formatTimerClock(startedAt: string | Date, now: Date = new Date()): string {
  const start = startedAt instanceof Date ? startedAt.getTime() : new Date(startedAt).getTime();
  const end = now.getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "00:00:00";
  const totalSeconds = Math.max(0, Math.floor((end - start) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * A running timer's minutes come from its start time. Whole minutes in the
 * entry's 1 to 1440 range, with a short press counting as one minute.
 */
export function elapsedMinutes(startedAt: string, now: Date = new Date()): number {
  const start = new Date(startedAt).getTime();
  const end = now.getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return TIME_MIN_MINUTES;
  const minutes = Math.floor((end - start) / 60_000);
  return Math.min(TIME_MAX_MINUTES, Math.max(TIME_MIN_MINUTES, minutes));
}

export function isRunningEntry(entry: { minutes: number | null; started_at?: string | null }): boolean {
  return entry.minutes === null;
}

export function canEditEntry(entry: { minutes: number | null }): boolean {
  return entry.minutes !== null;
}

export function entryEditRefusal(entry: { minutes: number | null }): string | null {
  return entry.minutes === null ? TIME_REFUSED.runningEdit : null;
}

export function entryWorkedMinutes(
  entry: { minutes: number | null; started_at?: string | null },
  now: Date = new Date(),
): number | null {
  if (entry.minutes !== null) return entry.minutes;
  if (!entry.started_at) return null;
  return elapsedMinutes(entry.started_at, now);
}

export function alreadyTimingLine(taskTitle: string | null | undefined): string {
  return `You are already timing ${taskTitle?.trim() || "another task"}. Stop it and start this one?`;
}

export type StartTimerDecision =
  | { kind: "start" }
  | { kind: "already"; message: string }
  | { kind: "confirm"; message: string; existingTaskTitle: string };

/** The one-running-timer-per-person rule, shared by the UI and the action. */
export function startTimerDecision(
  running: { taskId: string | null; taskTitle: string | null } | null,
  target: { taskId: string; taskTitle: string },
): StartTimerDecision {
  if (!running) return { kind: "start" };
  if (running.taskId === target.taskId) {
    return { kind: "already", message: TIME_REFUSED.alreadyTimingThis };
  }
  const existingTaskTitle = running.taskTitle?.trim() || "another task";
  return {
    kind: "confirm",
    message: alreadyTimingLine(existingTaskTitle),
    existingTaskTitle,
  };
}

export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function addCalendarDays(date: string, days: number): string {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/** Monday-first week start, the same week order the calendar uses. */
export function weekStartDate(date: string): string {
  const at = new Date(`${date}T12:00:00Z`);
  const weekday = at.getUTCDay();
  const back = (weekday + 6) % 7;
  return addCalendarDays(date, -back);
}

export function weekEndDate(weekStart: string): string {
  return addCalendarDays(weekStart, 6);
}

/**
 * The week starts Monday. With today given, the week stops at today in the
 * business date, the same Monday-through-today rule the readers use. Without
 * today it covers the whole Monday-to-Sunday week.
 */
export function isDateInWeek(spentOn: string, weekStart: string, today?: string): boolean {
  const nextStart = addCalendarDays(weekStart, 7);
  const last = today && today >= weekStart && today < nextStart
    ? today
    : addCalendarDays(weekStart, 6);
  return spentOn >= weekStart && spentOn <= last;
}

export function timeTotals(
  entries: ReadonlyArray<{ minutes: number; spentOn: string }>,
  weekStart: string,
  today?: string,
): { totalMinutes: number; weekMinutes: number } {
  let totalMinutes = 0;
  let weekMinutes = 0;
  for (const entry of entries) {
    if (!Number.isFinite(entry.minutes)) continue;
    totalMinutes += entry.minutes;
    if (isDateInWeek(entry.spentOn, weekStart, today)) weekMinutes += entry.minutes;
  }
  return { totalMinutes, weekMinutes };
}

export type ProjectTimeTotals = {
  totalMinutes: number;
  weekMinutes: number;
};

/**
 * Group readable time rows by project for the Projects list. A running timer
 * has minutes null and counts for nothing until it stops. The totals reuse the
 * same week rule and arithmetic as the project Time card.
 */
export function projectTimeTotalsByProject(
  rows: ReadonlyArray<{ projectId: string; minutes: number | null; spentOn: string }>,
  projectIds: readonly string[],
  weekStart: string,
  today?: string,
): Record<string, ProjectTimeTotals> {
  const wanted = new Set(projectIds);
  const grouped = new Map<string, Array<{ minutes: number; spentOn: string }>>();
  for (const id of projectIds) grouped.set(id, []);
  for (const row of rows) {
    if (!wanted.has(row.projectId)) continue;
    if (row.minutes === null || row.minutes === undefined) continue;
    if (!Number.isFinite(row.minutes)) continue;
    grouped.get(row.projectId)?.push({ minutes: row.minutes, spentOn: row.spentOn });
  }
  const totals: Record<string, ProjectTimeTotals> = {};
  for (const id of projectIds) {
    totals[id] = timeTotals(grouped.get(id) ?? [], weekStart, today);
  }
  return totals;
}

/** A person may delete their own entry; an owner may delete any in the business. */
export function canDeleteTimeEntry(
  entry: { tenantId?: string | null; createdBy: string | null },
  actor: { tenantId?: string | null; userId: string; isOwner: boolean },
): boolean {
  if (
    entry.tenantId != null &&
    actor.tenantId != null &&
    entry.tenantId !== actor.tenantId
  ) {
    return false;
  }
  if (actor.isOwner) return true;
  return entry.createdBy !== null && entry.createdBy === actor.userId;
}

export function deleteTimeEntryRefusal(
  entry: { tenantId?: string | null; createdBy: string | null },
  actor: { tenantId?: string | null; userId: string; isOwner: boolean },
): string | null {
  if (
    entry.tenantId != null &&
    actor.tenantId != null &&
    entry.tenantId !== actor.tenantId
  ) {
    return TIME_REFUSED.entry;
  }
  return canDeleteTimeEntry(entry, actor) ? null : TIME_REFUSED.ownDelete;
}

export function normalizeNote(value: string | null | undefined): { ok: true; note: string | null } | { ok: false; error: string } {
  if (value == null) return { ok: true, note: null };
  const note = value.replace(/\s+/g, " ").trim();
  if (!note) return { ok: true, note: null };
  if (note.length > TIME_NOTE_MAX) return { ok: false, error: TIME_REFUSED.note };
  return { ok: true, note };
}
