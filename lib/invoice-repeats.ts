import { invoiceMoneyWords } from "@/lib/invoice-words";
import { formatDate } from "@/lib/utils/format";

export const INVOICE_REPEAT_FREQUENCIES = ["weekly", "weeks", "monthly", "quarterly", "yearly"] as const;

/** The most weeks one repeat can wait between copies. */
export const INVOICE_REPEAT_MAX_WEEKS = 52;

export type InvoiceRepeatFrequency = (typeof INVOICE_REPEAT_FREQUENCIES)[number];
export type InvoiceRepeatState = "active" | "paused" | "stopped";

/** What each copy becomes: a draft Ana sends by hand, or a sent invoice. */
export const INVOICE_REPEAT_MODES = ["draft", "send"] as const;
export type InvoiceRepeatMode = (typeof INVOICE_REPEAT_MODES)[number];

export function isInvoiceRepeatMode(value: string): value is InvoiceRepeatMode {
  return (INVOICE_REPEAT_MODES as readonly string[]).includes(value);
}

export const INVOICE_REPEAT_MODE_OPTIONS: Array<{
  value: InvoiceRepeatMode;
  label: string;
}> = [
  { value: "draft", label: "A draft I send myself" },
  { value: "send", label: "The invoice, sent on the day" },
];

/** The one direct choice beside monthly: every 2 weeks is the weeks rule at 2. */
export const INVOICE_REPEAT_EVERY_TWO_WEEKS = "every-2-weeks" as const;

export const INVOICE_REPEAT_FREQUENCY_OPTIONS: Array<{
  value: InvoiceRepeatFrequency;
  label: string;
}> = [
  { value: "weekly", label: "Every week" },
  { value: "weeks", label: "Every N weeks" },
  { value: "monthly", label: "Every month" },
  { value: "quarterly", label: "Every 3 months" },
  { value: "yearly", label: "Every year" },
];

export const INVOICE_REPEAT = {
  title: "Repeats",
  press: "Repeat this invoice",
  modalTitle: "Repeat this invoice",
  modalDescription:
    "Choose how often, the first day, and whether each new invoice is a draft or goes out on the day. A draft waits for you to send it.",
  frequency: "How often",
  firstDay: "First day",
  mode: "Each copy",
  modeHint: "A draft waits for you. A sent invoice goes out on the day.",
  everyTwoWeeks: "Every 2 weeks",
  save: "Save repeat",
  saving: "Saving",
  saved: "Repeat saved",
  savedDetail: "The next copy follows the next date.",
  failed: "The repeat was not saved. Try again.",
  badDay: "Choose a valid first day.",
  pastDay: "Choose today or a later day.",
  notRepeatable: "Only a draft or sent invoice can repeat.",
  notFound: "That repeat is not in this business.",
  stoppedClosed: "A stopped repeat cannot start again.",
  empty: "No repeat is set on this invoice.",
  customerEmpty: "No repeat is set for this customer.",
  next: "Next copy",
  listTitle: "Repeats",
  listDescription:
    "Every invoice that repeats, the day of its next copy, and whether each copy is a draft or goes out on the day.",
  listEmpty: "No invoice repeats yet. Open a sent invoice and press Repeat this invoice.",
  openInvoice: "Open the invoice",
  openClient: "Open the client",
  on: "On",
  onHint: "On makes the copy. Off pauses the repeat.",
  lastCopy: "Last copy",
  madeToday: "Made today",
  sentToday: "Sent today",
  notSent: "Not sent",
  noClient: "No client",
  active: "Active",
  paused: "Paused",
  stopped: "Stopped",
  pause: "Pause",
  resume: "Resume",
  stop: "Stop",
  pauseTitle: "Pause this repeat?",
  pauseDescription: "No new draft opens while it is paused. You can resume it later.",
  pauseConfirm: "Pause repeat",
  pauseDone: "Repeat paused",
  pauseDetail: "No new draft opens while it is paused.",
  resumeDone: "Repeat resumed",
  resumeDetail: "The next draft will open on the next date.",
  stopTitle: "Stop this repeat?",
  stopDescription: "This repeat will make no more drafts. It cannot be started again.",
  stopConfirm: "Stop repeat",
  stoppedToast: "Repeat stopped",
  stoppedDetail: "This repeat will make no more drafts.",
  stateFailed: "The repeat was not changed. Try again.",
  endsAfter: "Last copy (optional)",
  endsAfterHint: "Leave it empty to repeat until you stop it.",
  badEnds: "The last copy must be a whole number from 1 to 999.",
  copies: (count: number) => (count === 1 ? "1 copy made." : `${count} copies made.`),
  pausedReasonTitle: "Why it paused",
  weeks: "Number of weeks",
  weeksHint: "A whole number from 1 to 52.",
  badWeeks: "The number of weeks must be a whole number from 1 to 52.",
} as const;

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

/** The first day of the month, and the last day of the same month. */
function monthBounds(date: string): { first: string; last: string } {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const first = `${date.slice(0, 7)}-01`;
  const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { first, last };
}

/**
 * The next copy date, the same rule the database uses: weekly adds 7 days,
 * every N weeks adds 7 x N days, and monthly, quarterly and yearly keep the
 * first day's day-of-month, clamped to the last day of a short month, so
 * 31 January monthly is 28 February.
 */
export function repeatNextDate(
  frequency: InvoiceRepeatFrequency,
  from: string,
  first: string,
  intervalWeeks = 1,
): string {
  if (frequency === "weekly") return toDate(toUtc(from) + 7 * DAY);
  if (frequency === "weeks") {
    const weeks = Math.min(Math.max(Math.trunc(intervalWeeks) || 1, 1), INVOICE_REPEAT_MAX_WEEKS);
    return toDate(toUtc(from) + 7 * weeks * DAY);
  }
  const months = frequency === "monthly" ? 1 : frequency === "quarterly" ? 3 : 12;
  const anchorDay = Number(first.slice(8, 10));
  const startFirst = monthBounds(from).first;
  const targetFirst = new Date(
    Date.UTC(
      Number(startFirst.slice(0, 4)),
      Number(startFirst.slice(5, 7)) - 1 + months,
      1,
    ),
  )
    .toISOString()
    .slice(0, 10);
  const last = monthBounds(targetFirst).last;
  return `${targetFirst.slice(0, 7)}-${String(Math.min(anchorDay, Number(last.slice(8, 10)))).padStart(2, "0")}`;
}

export type RepeatSummary = {
  frequency: InvoiceRepeatFrequency;
  nextDate: string;
  state: InvoiceRepeatState;
  copiesMade: number;
  endsAfter: number | null;
  intervalWeeks?: number;
};

function frequencyWords(frequency: InvoiceRepeatFrequency, intervalWeeks = 1): string {
  if (frequency === "weekly") return "weekly";
  if (frequency === "weeks") {
    const weeks = Math.min(Math.max(Math.trunc(intervalWeeks) || 1, 1), INVOICE_REPEAT_MAX_WEEKS);
    return weeks === 1 ? "every week" : `every ${weeks} weeks`;
  }
  if (frequency === "monthly") return "monthly";
  if (frequency === "quarterly") return "every 3 months";
  return "yearly";
}

/** The quiet line: "Repeats monthly. Next copy on 2027-01-22." */
export type RepeatRunState = "made" | "sent" | "failed";

/** What the last copy did: made, sent, or not sent with a reason. */
export function repeatRunState(run: {
  deliveredAt: string | null;
  deliveryError: string | null;
  mode: InvoiceRepeatMode;
}): RepeatRunState {
  if (run.deliveryError) return "failed";
  return run.deliveredAt && run.mode === "send" ? "sent" : "made";
}

/** The quiet words under a repeat row for its last copy. */
export function repeatLastRunWords(
  run: {
    periodDate: string;
    deliveredAt: string | null;
    deliveryError: string | null;
    mode: InvoiceRepeatMode;
  },
  today: string,
): string {
  const todayWords = run.periodDate === today;
  const state = repeatRunState(run);
  if (state === "failed") return INVOICE_REPEAT.notSent;
  if (state === "sent") {
    return todayWords ? INVOICE_REPEAT.sentToday : `Sent on ${dayWords(run.periodDate)}`;
  }
  return todayWords ? INVOICE_REPEAT.madeToday : `Made on ${dayWords(run.periodDate)}`;
}

function dayWords(day: string): string {
  return formatDate(day, "UTC");
}

/** The plain cadence for a list row: every month, every 2 weeks. */
export function repeatCadenceWords(
  frequency: InvoiceRepeatFrequency,
  intervalWeeks = 1,
): string {
  if (frequency === "weekly") return "Every week";
  if (frequency === "weeks") {
    const weeks = Math.min(Math.max(Math.trunc(intervalWeeks) || 1, 1), INVOICE_REPEAT_MAX_WEEKS);
    return weeks === 1 ? "Every week" : `Every ${weeks} weeks`;
  }
  if (frequency === "monthly") return "Every month";
  if (frequency === "quarterly") return "Every 3 months";
  return "Every year";
}

export function repeatModeWords(mode: InvoiceRepeatMode): string {
  return mode === "send" ? "sent on the day" : "a draft each time";
}

export function repeatSummaryWords(summary: RepeatSummary): string {
  const head = `Repeats ${frequencyWords(summary.frequency, summary.intervalWeeks)}.`;
  const made = summary.copiesMade > 0 ? ` ${INVOICE_REPEAT.copies(summary.copiesMade)}` : "";
  if (summary.state === "paused") return `${head} Paused.${made}`;
  if (summary.state === "stopped") {
    const limit = summary.endsAfter ? ` after ${summary.endsAfter} copies` : "";
    return `${head} Stopped${limit}.${made}`;
  }
  return `${head} Next copy on ${summary.nextDate}.${made}`;
}

export function isInvoiceRepeatFrequency(value: string): value is InvoiceRepeatFrequency {
  return (INVOICE_REPEAT_FREQUENCIES as readonly string[]).includes(value);
}

export function isValidIsoDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function invoiceRepeatOrdinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  const mod10 = day % 10;
  if (mod10 === 1) return `${day}st`;
  if (mod10 === 2) return `${day}nd`;
  if (mod10 === 3) return `${day}rd`;
  return `${day}th`;
}

export function repeatRuleWords(input: {
  customerName: string;
  totalCents: number;
  currency: string | null;
  frequency: InvoiceRepeatFrequency;
  firstDate: string;
  intervalWeeks?: number;
}): string {
  const customer = input.customerName.trim() || "the customer";
  const amount = invoiceMoneyWords(input.totalCents, input.currency);
  const date = new Date(`${input.firstDate}T00:00:00.000Z`);
  const valid = isValidIsoDay(input.firstDate) && !Number.isNaN(date.getTime());
  const day = valid ? date.getUTCDate() : 1;
  const weekday = valid
    ? new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(date)
    : "Monday";
  const month = valid
    ? new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(date)
    : "January";
  const head = `A new draft for ${customer}, ${amount},`;
  if (input.frequency === "weekly") return `${head} every week on ${weekday}.`;
  if (input.frequency === "weeks") {
    return `${head} ${frequencyWords("weeks", input.intervalWeeks)} on ${weekday}.`;
  }
  if (input.frequency === "monthly") {
    return `${head} on the ${invoiceRepeatOrdinal(day)} of every month.`;
  }
  if (input.frequency === "quarterly") {
    return `${head} on the ${invoiceRepeatOrdinal(day)} of every 3 months.`;
  }
  return `${head} on the ${invoiceRepeatOrdinal(day)} of ${month} every year.`;
}
