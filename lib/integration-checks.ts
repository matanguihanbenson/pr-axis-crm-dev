/**
 * The six connections the owner can check, in plain words. A row carries only
 * a yes or no for its key, so no secret can reach the screen.
 */

export type ConnectionId =
  | "email"
  | "inbound-mail"
  | "whatsapp"
  | "telephony"
  | "file-storage"
  | "payments";

export type ConnectionFacts = Record<ConnectionId, boolean>;

export type ConnectionRow = {
  id: ConnectionId;
  name: string;
  does: string;
  actionHref: string;
  ready: boolean;
};

const DEFINITIONS: ReadonlyArray<Omit<ConnectionRow, "ready">> = [
  {
    id: "email",
    name: "Email sending",
    does: "Sends your follow-ups, quotes and invoices by email, with your verified from address.",
    actionHref: "/settings?tab=email",
  },
  {
    id: "inbound-mail",
    name: "Inbound mail webhook",
    does: "Brings a customer's email answer back into the CRM.",
    actionHref: "/support/guides/setup/the-address-customers-answer",
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    does: "Sends WhatsApp messages from your business number.",
    actionHref: "/settings?tab=connections",
  },
  {
    id: "telephony",
    name: "Telephony",
    does: "Sends and receives texts and calls on your business number.",
    actionHref: "/settings?tab=connections",
  },
  {
    id: "file-storage",
    name: "File storage",
    does: "Keeps the files you upload on a person, a company or an invoice.",
    actionHref: "/support/guides/contacts-companies/the-contact-page",
  },
  {
    id: "payments",
    name: "Payments",
    does: "Takes plan payments and sends the receipt back to the app.",
    actionHref: "/settings/plan",
  },
];

export function connectionRows(facts: ConnectionFacts): ConnectionRow[] {
  return DEFINITIONS.map((row) => ({ ...row, ready: facts[row.id] === true }));
}

/** "4 of 6 connections are ready." and the plain line when the list is empty. */
export function readinessLine(rows: ConnectionRow[]): string {
  if (rows.length === 0) return "No connections to check.";
  const ready = rows.filter((row) => row.ready).length;
  return `${ready} of ${rows.length} ${rows.length === 1 ? "connection is" : "connections are"} ready.`;
}

export const CONNECTION_STATUS = {
  ready: "Connected",
  missing: "Not set up",
  action: "Set it up",
  needsCheck: "Needs a check",
} as const;

/** Inbound mail is a webhook secret and file storage has no provider to ask. */
export const UNTESTABLE_CONNECTIONS: ReadonlyArray<ConnectionId> = [
  "inbound-mail",
  "file-storage",
];

export const CONNECTION_CHECK_COPY = {
  action: "Test connection",
  checking: "Checking the connection...",
  works: "The connection works. Tested just now.",
  failed: (message: string) => `This key did not work. ${message}`,
  unsupported: "This connection has no safe read check, so it cannot be tested here.",
  limited: "You tested this a moment ago. Wait a minute and try again.",
  notOwner: "Only the owner can test a connection.",
  session: "Your session ended. Sign in and try again.",
  failedGeneric: "The service could not be reached.",
} as const;

export type StoredConnectionCheck = {
  ok: boolean;
  message: string | null;
  checkedAt: string;
};

/**
 * The badge tells the truth: a connection that was tested and failed shows
 * "Needs a check" until a later check passes. A key being saved proves
 * nothing on its own.
 */
export function connectionBadge(
  row: ConnectionRow,
  last: StoredConnectionCheck | null,
): { label: string; tone: "ok" | "warn"; line: string | null } {
  if (!row.ready) {
    return { label: CONNECTION_STATUS.missing, tone: "warn", line: null };
  }
  if (last && !last.ok) {
    return {
      label: CONNECTION_STATUS.needsCheck,
      tone: "warn",
      line: "The last check failed, so this connection may not work. Test it again.",
    };
  }
  return { label: CONNECTION_STATUS.ready, tone: "ok", line: null };
}

function localParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const take = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { day: take("day"), month: take("month"), time: `${take("hour")}:${take("minute")}` };
}

/** "Last checked: today at 14:02" in the business time zone. */
export function lastCheckedLine(
  checkedAt: string,
  timezone: string,
  now: Date = new Date(),
): string {
  const when = new Date(checkedAt);
  if (Number.isNaN(when.getTime())) return "Last checked: never.";
  const checked = localParts(when, timezone);
  const today = localParts(now, timezone);
  const day =
    checked.day === today.day && checked.month === today.month
      ? "today"
      : `on ${checked.day} ${checked.month}`;
  return `Last checked: ${day} at ${checked.time}.`;
}
