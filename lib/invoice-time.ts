/**
 * The rules and the words of "Add tracked time" on a draft invoice. The dialog,
 * the server action and the tests share this module, so the hours, the rounding
 * and the refusals are written once.
 */

export const INVOICE_TIME_COPY = {
  press: "Add tracked time",
  title: "Add tracked time",
  description:
    "Logged hours for this customer. A running timer never counts, and a row already on a draft is marked.",
  empty: "No logged hours in this range.",
  emptyUsed: "Every row in this range is already on a draft. Tick the box to see them.",
  loading: "Adding the tracked time...",
  saved: "Tracked time added",
  notSavedTitle: "Not saved",
  add: "Add to invoice",
  total: "Total to add",
  rate: "Hours rate",
  showUsed: "Show hours already on a draft",
  usedRow: "On a draft invoice",
  columns: {
    date: "Date",
    project: "Project",
    task: "Task",
    person: "Person",
    note: "Note",
    duration: "Duration",
  },
  ranges: {
    this_week: "This week",
    last_week: "Last week",
    this_month: "This month",
    custom: "Custom",
  },
  modes: {
    project: "One line per project",
    entry: "One line per entry",
  },
  refusals: {
    notDraft: "Only a draft invoice can take tracked time.",
    role: "Only the owner can add tracked time.",
    noEntries: "Pick at least one logged entry.",
    zeroRate: "The hours rate must be more than zero.",
    used: "One of those entries is already on another invoice.",
    foreign: "One of those entries is not in this business.",
    notSaved: "The tracked time did not save. Nothing was marked, and the lines stayed off the invoice.",
  },
} as const;

export type TimeRangeKey = "this_week" | "last_week" | "this_month" | "custom";
export type LineMode = "project" | "entry";

const DAY = 86_400_000;

function toUtc(date: string): number {
  return Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
}

function toDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function shiftDays(date: string, days: number): string {
  return toDate(toUtc(date) + days * DAY);
}

/** Monday of the week the date falls in; 0 is Monday. */
export function weekStart(date: string): string {
  const index = (new Date(toUtc(date)).getUTCDay() + 6) % 7;
  return shiftDays(date, -index);
}

/**
 * The date range the dialog asks for. This week runs Monday to today, last
 * week is the whole week before it, this month is the first of the month to
 * today, and custom is the two dates the owner picked.
 */
export function timeRange(
  key: TimeRangeKey,
  today: string,
  custom?: { from: string | null; to: string | null },
): { from: string; to: string } {
  if (key === "last_week") {
    const start = shiftDays(weekStart(today), -7);
    return { from: start, to: shiftDays(start, 6) };
  }
  if (key === "this_month") {
    return { from: `${today.slice(0, 7)}-01`, to: today };
  }
  if (key === "custom") {
    const from = custom?.from || today;
    const to = custom?.to || today;
    return from <= to ? { from, to } : { from: to, to: from };
  }
  return { from: weekStart(today), to: today };
}

/** Hours to two decimals, the number the invoice line keeps. */
export function hoursQuantity(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

/** Hours as the line's quantity text, always two decimals. */
export function hoursText(minutes: number): string {
  return hoursQuantity(minutes).toFixed(2);
}

export function minutesWords(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  if (rest === 0) return `${hours}h`;
  return `${hours}h ${rest}m`;
}

/** Money for the hours at the rate, rounded half up, in cents. */
export function lineAmountCents(minutes: number, rateCents: number): number {
  if (minutes <= 0 || rateCents <= 0) return 0;
  return Math.floor((minutes * rateCents) / 60 + 0.5);
}

export type TimeEntryForLine = {
  id: string;
  minutes: number;
  spentOn: string;
  note: string | null;
  projectId: string | null;
  projectName: string | null;
  taskTitle: string | null;
};

export type InvoiceTimeLineDraft = {
  description: string;
  quantity: number;
  unitPriceCents: number;
  amountCents: number;
};

function projectLabel(entry: TimeEntryForLine): string {
  return entry.projectName?.trim() || "No project";
}

export function entryDescription(entry: TimeEntryForLine): string {
  const parts = [projectLabel(entry)];
  if (entry.taskTitle?.trim()) parts.push(entry.taskTitle.trim());
  parts.push(minutesWords(entry.minutes));
  if (entry.note?.trim()) parts.push(entry.note.trim());
  return parts.join(": ");
}

export function projectDescription(
  projectName: string,
  minutes: number,
  notes: string[],
): string {
  const text = `${projectName}: ${hoursText(minutes)} hours`;
  const note = notes.map((item) => item.trim()).filter(Boolean).join("; ");
  return note ? `${text} (${note})` : text;
}

/**
 * The lines the dialog will add. One line per project sums the minutes of the
 * ticked entries of that project; one line per entry writes a line each. The
 * amount is the minutes at the rate, rounded once per line.
 */
export function buildInvoiceTimeLines(
  entries: TimeEntryForLine[],
  options: { mode: LineMode; rateCents: number },
): InvoiceTimeLineDraft[] {
  const rateCents = Math.round(options.rateCents);
  if (entries.length === 0 || rateCents <= 0) return [];

  if (options.mode === "entry") {
    return entries.map((entry) => ({
      description: entryDescription(entry),
      quantity: hoursQuantity(entry.minutes),
      unitPriceCents: rateCents,
      amountCents: lineAmountCents(entry.minutes, rateCents),
    }));
  }

  const groups = new Map<string, { name: string; minutes: number; notes: string[] }>();
  for (const entry of entries) {
    const key = entry.projectId ?? "";
    const group = groups.get(key) ?? { name: projectLabel(entry), minutes: 0, notes: [] };
    group.minutes += entry.minutes;
    if (entry.note?.trim()) group.notes.push(entry.note.trim());
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    description: projectDescription(group.name, group.minutes, group.notes),
    quantity: hoursQuantity(group.minutes),
    unitPriceCents: rateCents,
    amountCents: lineAmountCents(group.minutes, rateCents),
  }));
}

export function linesTotalCents(lines: InvoiceTimeLineDraft[]): number {
  return lines.reduce((sum, line) => sum + line.amountCents, 0);
}

/**
 * The plain refusal before any write. The database repeats the tenant, state
 * and single-use checks, because a raw caller can skip this function.
 */
export function invoiceTimeRefusal(input: {
  state: string | null;
  isOwner: boolean;
  entryCount: number;
  rateCents: number;
  usedCount?: number;
}): string | null {
  if (!input.isOwner) return INVOICE_TIME_COPY.refusals.role;
  if (!input.state || input.state !== "draft") return INVOICE_TIME_COPY.refusals.notDraft;
  if (input.rateCents <= 0) return INVOICE_TIME_COPY.refusals.zeroRate;
  if (input.entryCount === 0) return INVOICE_TIME_COPY.refusals.noEntries;
  if ((input.usedCount ?? 0) > 0) return INVOICE_TIME_COPY.refusals.used;
  return null;
}
