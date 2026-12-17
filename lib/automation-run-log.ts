import {
  addDays,
  dateInZone,
  hourInZone,
  zonedTimeToUtc,
} from "@/lib/booking";
import {
  triggerLabel,
  type AutomationStep,
  type AutomationTrigger,
} from "@/lib/automations";

export const AUTOMATION_QUIET_START_HOUR = 21;
export const AUTOMATION_QUIET_END_HOUR = 8;
export const AUTOMATION_QUIET_START = "21:00";
export const AUTOMATION_QUIET_END = "08:00";
export const AUTOMATION_RUN_LOG_PAGE_SIZE = 50;
export const AUTOMATION_RUN_LOG_MAX_PAGE = 20;
export const AUTOMATION_RUN_LOG_EMPTY = "No automation has run yet.";

export type AutomationRunLogRowStatus = "pending" | "running" | "ok" | "skipped" | "failed";

export type AutomationRunLogRow = {
  id: string;
  automationId: string;
  triggerType: AutomationTrigger;
  sourceRecordId: string;
  stepIndex: number;
  action: AutomationStep | Record<string, never>;
  status: AutomationRunLogRowStatus;
  dueAt: string;
  originalDueAt: string;
  heldUntil: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string | null;
};

export type AutomationRunLogStep = {
  key: string;
  index: number;
  status: "ok" | "skipped" | "failed" | "held";
  text: string;
};

export type AutomationRunLogResult = "Successful" | "Failed" | "Held";

export type AutomationRunLogEntry = {
  id: string;
  automationId: string;
  automationName: string;
  trigger: string;
  at: string;
  createdAt: string;
  result: AutomationRunLogResult;
  tone: "ok" | "danger" | "warn";
  reason: string | null;
  heldNote: string | null;
  steps: AutomationRunLogStep[];
};

export type AutomationRunSchedule = {
  dueAt: Date;
  heldUntil: Date | null;
  originalDueAt: Date;
};

export function isQuietHours(date: Date, timeZone: string): boolean {
  const hour = hourInZone(date, timeZone);
  return hour >= AUTOMATION_QUIET_START_HOUR || hour < AUTOMATION_QUIET_END_HOUR;
}

export function quietHoursEnd(date: Date, timeZone: string): Date {
  const localDay = dateInZone(date, timeZone);
  const day =
    hourInZone(date, timeZone) >= AUTOMATION_QUIET_START_HOUR
      ? addDays(localDay, 1)
      : localDay;
  return zonedTimeToUtc(day, AUTOMATION_QUIET_END, timeZone);
}

export function scheduleAutomationRun(dueAt: Date, timeZone: string): AutomationRunSchedule {
  if (!isQuietHours(dueAt, timeZone)) {
    return { dueAt, heldUntil: null, originalDueAt: dueAt };
  }
  const heldUntil = quietHoursEnd(dueAt, timeZone);
  return { dueAt: heldUntil, heldUntil, originalDueAt: dueAt };
}

export function formatRunDelay(minutes: number): string {
  const total = Math.max(1, Math.round(minutes));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const rest = total % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? "day" : "days"}`);
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
  if (rest > 0 && days === 0) parts.push(`${rest} ${rest === 1 ? "minute" : "minutes"}`);
  return parts.join(" ") || "1 minute";
}

export function lateDelayNote(originalDueAt: string, finishedAt: string): string | null {
  const diff = new Date(finishedAt).getTime() - new Date(originalDueAt).getTime();
  if (!Number.isFinite(diff) || diff <= 0) return null;
  return `Went out late by ${formatRunDelay(diff / 60_000)} because quiet hours run from ${AUTOMATION_QUIET_START} to ${AUTOMATION_QUIET_END}.`;
}

function clockInZone(value: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(value);
  const byType = Object.fromEntries(
    parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]),
  );
  return `${byType.hour ?? "00"}:${byType.minute ?? "00"}`;
}

export function heldUntilLabel(
  heldUntil: string,
  referenceAt: string,
  timeZone: string,
): string {
  const heldDate = new Date(heldUntil);
  const refDate = new Date(referenceAt);
  const clock = clockInZone(heldDate, timeZone);
  if (dateInZone(heldDate, timeZone) === dateInZone(refDate, timeZone)) return clock;
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
  }).format(heldDate);
  return `${clock} on ${day}`;
}

export function heldNoteFor(
  heldUntil: string,
  referenceAt: string,
  timeZone: string,
): string {
  return `Held until ${heldUntilLabel(heldUntil, referenceAt, timeZone)} because quiet hours run from ${AUTOMATION_QUIET_START} to ${AUTOMATION_QUIET_END}.`;
}

export function automationRunGroupKey(
  row: Pick<AutomationRunLogRow, "automationId" | "sourceRecordId" | "triggerType">,
): string {
  return `${row.automationId}:${row.sourceRecordId}:${row.triggerType}`;
}

function stepAction(
  row: AutomationRunLogRow,
): { kind: "send_email"; templateId: string } | { kind: "add_note"; text: string } | null {
  const raw = row.action as { action?: unknown; templateId?: unknown; text?: unknown } | null;
  if (raw?.action === "send_email" && typeof raw.templateId === "string") {
    return { kind: "send_email", templateId: raw.templateId };
  }
  if (raw?.action === "add_note" && typeof raw.text === "string") {
    return { kind: "add_note", text: raw.text };
  }
  return null;
}

function stepActionText(
  row: AutomationRunLogRow,
  templateNames: Record<string, string>,
): string {
  const action = stepAction(row);
  if (row.status === "ok") {
    if (action?.kind === "send_email") {
      const name = templateNames[action.templateId]?.trim();
      return name ? `Sent the template email: ${name}` : "Sent the template email";
    }
    if (action?.kind === "add_note") return "Added the note";
    return "Step completed";
  }
  if (row.status === "skipped") {
    return `Skipped: ${row.error?.trim() || "The step did not run."}`;
  }
  if (row.status === "failed") {
    return `Failed: ${row.error?.trim() || "The step did not run."}`;
  }
  if (row.status === "pending") {
    if (action?.kind === "send_email") return "Waiting to send the template email";
    if (action?.kind === "add_note") return "Waiting to add the note";
    return "Waiting to run";
  }
  return "Step did not run";
}

function isLogRow(row: AutomationRunLogRow): boolean {
  return (
    row.status === "ok" ||
    row.status === "skipped" ||
    row.status === "failed" ||
    (row.status === "pending" && Boolean(row.heldUntil))
  );
}

function earliest(values: string[]): string {
  return values.reduce((first, next) => (next < first ? next : first));
}

function latest(values: string[]): string {
  return values.reduce((first, next) => (next > first ? next : first));
}

function buildEntry(
  key: string,
  rows: AutomationRunLogRow[],
  automationNames: Record<string, string>,
  templateNames: Record<string, string>,
  timeZone: string,
): AutomationRunLogEntry {
  const ordered = [...rows].sort((left, right) => left.stepIndex - right.stepIndex);
  const first = ordered[0];
  const held = ordered.some((row) => row.status === "pending" && row.heldUntil);
  const allOk = ordered.every((row) => row.status === "ok");
  const result: AutomationRunLogResult = held
    ? "Held"
    : allOk
      ? "Successful"
      : "Failed";
  const createdAt = earliest(ordered.map((row) => row.createdAt));
  const finishedAt = latest(ordered.map((row) => row.finishedAt ?? row.updatedAt));
  const at = held ? createdAt : finishedAt;
  const heldUntil = ordered.find((row) => row.heldUntil)?.heldUntil ?? null;
  const originalDueAt = first?.originalDueAt ?? first?.dueAt ?? at;
  let heldNote: string | null = null;
  if (held && heldUntil) {
    heldNote = heldNoteFor(heldUntil, createdAt, timeZone);
  } else if (!held && heldUntil) {
    heldNote = lateDelayNote(originalDueAt, at);
  }
  const failedRow = ordered.find((row) => row.status === "failed" || row.status === "skipped");
  const reason =
    result === "Failed"
      ? failedRow?.error?.trim() || "The automation step did not run."
      : null;
  const automationName = first
    ? automationNames[first.automationId]?.trim() || "Automation"
    : "Automation";
  const steps: AutomationRunLogStep[] = ordered.map((row) => ({
    key: row.id,
    index: row.stepIndex,
    status: row.status === "pending" ? "held" : (row.status as "ok" | "skipped" | "failed"),
    text: stepActionText(row, templateNames),
  }));
  return {
    id: key,
    automationId: first?.automationId ?? "",
    automationName,
    trigger: first ? triggerLabel(first.triggerType) : "Automation",
    at,
    createdAt,
    result,
    tone: held ? "warn" : allOk ? "ok" : "danger",
    reason,
    heldNote,
    steps,
  };
}

export function buildAutomationRunLog(input: {
  rows: readonly AutomationRunLogRow[];
  automationNames: Record<string, string>;
  templateNames: Record<string, string>;
  timeZone: string;
  limit: number;
}): { entries: AutomationRunLogEntry[]; hasMore: boolean } {
  const groups = new Map<string, AutomationRunLogRow[]>();
  for (const row of input.rows) {
    if (!isLogRow(row)) continue;
    const key = automationRunGroupKey(row);
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  const entries = [...groups.entries()].map(([key, rows]) =>
    buildEntry(key, rows, input.automationNames, input.templateNames, input.timeZone),
  );
  entries.sort(
    (left, right) =>
      right.at.localeCompare(left.at) ||
      right.createdAt.localeCompare(left.createdAt) ||
      left.id.localeCompare(right.id),
  );
  const limit = Math.max(1, Math.trunc(input.limit));
  return { entries: entries.slice(0, limit), hasMore: entries.length > limit };
}
