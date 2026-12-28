import { addDays, zonedTimeToUtc } from "@/lib/booking";
import { isValidDateString } from "@/lib/time-entries";

/** Send later: a draft goes out at a day and time in the business's own zone. */
export const INVOICE_SCHEDULE = {
  title: "Send later",
  description: "Pick a day and a time in your business time zone. The invoice goes out then.",
  dayLabel: "Day",
  timeLabel: "Time",
  press: "Schedule the send",
  scheduling: "Scheduling...",
  scheduled: "Scheduled",
  cancel: "Cancel the send",
  cancelled: "Send cancelled",
  cancelNote: "The invoice stays a draft and you can send it now or later.",
  invalidDay: "Pick a day that is today or later.",
  invalidTime: "Pick a time, like 8:00 AM.",
  failed: "The send could not be scheduled.",
  late: "This send is late. It goes out on the next try.",
  infoTitle: "Send later",
  infoBody:
    "The invoice goes out at the day and time you pick, in your business time zone. It uses the same email, the same link and the same history row as sending now. You can cancel it until it sends. When a mail limit stops it, it waits and goes out on the next try, and the invoice says it is late.",
} as const;

const TIME_KEY = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseScheduleTime(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  return TIME_KEY.test(text) ? text : null;
}

/** True when the day is a real day and not before today. */
export function scheduleDayOk(day: string | null | undefined, today: string): boolean {
  const text = (day ?? "").trim();
  if (!isValidDateString(text)) return false;
  return text >= today;
}

/** The exact instant for a business-local day and time. */
export function scheduledSendIso(day: string, time: string, timeZone: string): string {
  return zonedTimeToUtc(day, time, timeZone).toISOString();
}

/** The business-local day of an instant, as YYYY-MM-DD. */
export function businessDayOf(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

function clockWords(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(instant);
}

/** "Today at 8:00 AM", "Tomorrow at 8:00 AM", "30 Dec at 8:00 AM". */
export function scheduledSendWords(atIso: string, now: Date, timeZone: string): string {
  const at = new Date(atIso);
  if (Number.isNaN(at.getTime())) return "";
  const today = businessDayOf(now, timeZone);
  const day = businessDayOf(at, timeZone);
  const clock = clockWords(at, timeZone);
  if (day === today) return `Today at ${clock}`;
  if (day === addDays(today, 1)) return `Tomorrow at ${clock}`;
  const words = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
  }).format(at);
  return `${words} at ${clock}`;
}

export function scheduledSendLine(atIso: string, now: Date, timeZone: string): string {
  const words = scheduledSendWords(atIso, now, timeZone);
  return `Sends ${words.charAt(0).toLowerCase()}${words.slice(1)}`;
}

/** True when the instant has gone by and the invoice is still a draft. */
export function scheduledSendLate(atIso: string | null, now: Date): boolean {
  if (!atIso) return false;
  const at = new Date(atIso);
  return !Number.isNaN(at.getTime()) && at.getTime() <= now.getTime();
}
