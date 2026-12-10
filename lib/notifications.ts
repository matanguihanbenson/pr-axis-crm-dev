/** The kind of work a row belongs to, used by the inbox tabs and filters. */
export type NotificationKind = "decision" | "email" | "notice";

/** Where a row sits in the inbox. A row starts open. */
export type NotificationStatus = "open" | "snoozed" | "done" | "archived";

/** One unread inbox row the bell lists. */
export type AppNotification = {
  id: string;
  href: string;
  label: string;
  detail?: string;
  time?: string;
};

/** One real notification the inbox lists. */
export type NotificationItem = {
  id: string;
  href: string;
  label: string;
  detail: string;
  kind: NotificationKind;
  /** The screen the row opens, used by the filters. */
  source: string;
  /** A server-formatted time, so the server and the client render the same text. */
  time?: string;
  /** The full text a message carries, when the detail should show more than `detail`. */
  body?: string;
  /** Labeled facts for the detail, such as a booking's date, time and contact. */
  fields?: Array<{ label: string; value: string }>;
  unread: boolean;
  status?: NotificationStatus;
};

export const CLIENT_NOTIFICATIONS_HREF = "/notifications";
export const ADMIN_NOTIFICATIONS_HREF = "/admin/notifications";

function formatter(options: Intl.DateTimeFormatOptions, timeZone?: string | null) {
  try {
    return new Intl.DateTimeFormat("en-US", timeZone ? { ...options, timeZone } : options);
  } catch {
    return new Intl.DateTimeFormat("en-US", options);
  }
}

export function notificationTime(iso: string, timeZone?: string | null): string {
  return formatter({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }, timeZone).format(
    new Date(iso),
  );
}

export function notificationDay(iso: string, timeZone?: string | null): string {
  return formatter({ weekday: "short", month: "short", day: "numeric", year: "numeric" }, timeZone).format(
    new Date(iso),
  );
}

export function notificationClock(iso: string, timeZone?: string | null): string {
  return formatter({ hour: "numeric", minute: "2-digit" }, timeZone).format(new Date(iso));
}

export function bookingDay(date: string): string {
  return formatter({ weekday: "short", month: "short", day: "numeric", year: "numeric" }, "UTC").format(
    new Date(`${date}T00:00:00Z`),
  );
}

/**
 * The bell lists open rows the signed-in user has not read, so its number and
 * its panel agree with the inbox screen and both drop when a row is read.
 */
export function bellNotifications(items: readonly NotificationItem[]): AppNotification[] {
  return items
    .filter((item) => item.unread && (item.status ?? "open") === "open")
    .map(({ id, href, label, detail, time }) => ({ id, href, label, detail, time }));
}
