/**
 * The four answers a customer's own link can give. The rule lives here, away
 * from the page and the database, so a test can prove it without a browser.
 */
export type ManageState = "cancellable" | "cancelled" | "closed" | "past";

export const DEFAULT_MANAGE_CUTOFF_HOURS = 12;

/** A cutoff that is missing, empty or not a number falls back to twelve hours. */
export function manageCutoffHours(value: unknown): number {
  if (value === null || value === undefined) return DEFAULT_MANAGE_CUTOFF_HOURS;
  const text = typeof value === "number" ? String(value) : String(value).trim();
  if (text === "") return DEFAULT_MANAGE_CUTOFF_HOURS;
  const hours = Number(text);
  if (!Number.isFinite(hours) || hours < 0) return DEFAULT_MANAGE_CUTOFF_HOURS;
  return Math.floor(hours);
}

/**
 * A customer may change a booking until the cutoff before it starts. A booking
 * that already started, or one inside the cutoff, is closed to the customer and
 * names the phone instead. A cancelled booking says when it was cancelled.
 */
export function manageStateFor(input: {
  status: string;
  startsAt: string;
  now: Date;
  cutoffHours: number;
}): ManageState {
  if (input.status === "cancelled") return "cancelled";
  const start = new Date(input.startsAt).getTime();
  if (!Number.isFinite(start)) return "closed";
  const now = input.now.getTime();
  if (start <= now) return "past";
  if (start - now <= input.cutoffHours * 60 * 60 * 1000) return "closed";
  return "cancellable";
}

/** "13 Dec 2026, 14:02" in the business's own clock. */
export function manageMoment(iso: string, timeZone: string): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(date);
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(date);
  return `${day}, ${time}`;
}

export function manageWhen(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
}

export function manageLength(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "30 minutes";
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "1 hour" : `${hours} hours`;
  }
  return `${minutes} minutes`;
}
