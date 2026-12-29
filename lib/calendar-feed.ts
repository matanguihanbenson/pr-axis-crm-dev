/**
 * The phone calendar is a plain `.ics` file with the due days of one business.
 * It never carries money, so a member who cannot see money loses nothing and a
 * leaked address cannot show an amount.
 */
export const PHONE_CALENDAR = {
  title: "Your phone calendar",
  line: "Subscribe once and your due days appear on your phone.",
  copy: "Copy the address",
  copied: "Copied",
  rotate: "Make a new address",
  warning: "Anyone with this address can read these dates. Make a new one if it leaks.",
  copiedToast: "The address was copied.",
  rotatedToast: "The new address is ready. The old one has stopped working.",
  addressLabel: "Your phone calendar address",
  infoTitle: "Your phone calendar",
  infoBody:
    "This address serves a calendar file that Google Calendar, Apple Calendar and Outlook can subscribe to. It lists each unpaid invoice on its due day, each unpaid bill on its day, each open task with a due day and each follow up on its day. A paid invoice or a paid bill leaves the calendar on the next read, and a deleted record never appears. The file holds dates and titles only, never an amount. Make a new address to replace it at once; the old address stops working.",
} as const;

export const CALENDAR_FEED_PATH = "/api/calendar";

/** The path part of the address, with the file name the calendar apps expect. */
export function calendarFeedPath(secret: string): string {
  return `${CALENDAR_FEED_PATH}/${secret}.ics`;
}

export function isCalendarSecret(value: string): boolean {
  return /^[A-Za-z0-9_-]{32,64}$/.test(value);
}

export type CalendarFeedEntry = {
  /** Stable per record, so a subscriber updates one event and not two. */
  uid: string;
  /** A calendar day, YYYY-MM-DD. */
  date: string;
  title: string;
};

type InvoiceInput = { id: string; number: string; state: string; dueDate: string | null; contactName: string | null };
type BillInput = { id: string; day: string; note: string | null; paidTo: string };
type TaskInput = { id: string; title: string; dueDate: string };
type FollowUpInput = { id: string; title: string; actionDue: string | null };

/** "INV-0004" reads as "0004", so the entry says "Invoice 0004 for Ana Studio is due." */
export function invoiceNumberWords(number: string): string {
  return number.trim().replace(/^inv[-_ ]*/i, "").trim() || number.trim();
}

/**
 * The events of one business. A sent invoice and an unpaid bill are the only
 * money rows that count; a draft, a paid row or a void invoice never becomes
 * an event, and a follow up needs a day to sit on.
 */
export function calendarEntries(input: {
  invoices: readonly InvoiceInput[];
  bills: readonly BillInput[];
  tasks: readonly TaskInput[];
  followUps: readonly FollowUpInput[];
}): CalendarFeedEntry[] {
  const entries: CalendarFeedEntry[] = [];
  for (const invoice of input.invoices) {
    if (invoice.state !== "sent" || !invoice.dueDate) continue;
    const who = invoice.contactName?.trim() || "your customer";
    entries.push({
      uid: `invoice-${invoice.id}`,
      date: invoice.dueDate.slice(0, 10),
      title: `Invoice ${invoiceNumberWords(invoice.number)} for ${who} is due`,
    });
  }
  for (const bill of input.bills) {
    const name = bill.note?.trim() || bill.paidTo.trim();
    if (!name) continue;
    entries.push({ uid: `bill-${bill.id}`, date: bill.day.slice(0, 10), title: `${name} is due` });
  }
  for (const task of input.tasks) {
    const title = task.title.trim();
    if (!title) continue;
    entries.push({ uid: `task-${task.id}`, date: task.dueDate.slice(0, 10), title });
  }
  for (const followUp of input.followUps) {
    const title = followUp.title.trim();
    if (!title || !followUp.actionDue) continue;
    entries.push({ uid: `follow-up-${followUp.id}`, date: followUp.actionDue.slice(0, 10), title });
  }
  return entries.toSorted((left, right) => left.date.localeCompare(right.date) || left.title.localeCompare(right.title) || left.uid.localeCompare(right.uid));
}

/** RFC 5545 text: a backslash, a comma, a semicolon and a newline are escaped. */
export function escapeCalendarText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** A content line longer than 75 bytes continues on the next line with one space. */
function foldLine(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let start = 0;
  let limit = 75;
  while (start < bytes.length) {
    let end = Math.min(start + limit, bytes.length);
    while (end > start && (bytes[end] ?? 0) >= 0x80) end -= 1;
    parts.push(bytes.subarray(start, end).toString("utf8"));
    start = end;
    limit = 74;
  }
  return parts.join("\r\n ");
}

function calendarDayAfter(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function stamp(now: Date): string {
  return `${now.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
}

/** A normal calendar file: all-day entries, one per record, newest title on the day. */
export function buildCalendarFeed(entries: readonly CalendarFeedEntry[], options: { name: string; now: Date }): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//pr-axis//Phone calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeCalendarText(options.name)}`,
  ];
  const createdAt = stamp(options.now);
  for (const entry of entries) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${entry.uid}@pr-axis`,
      `DTSTAMP:${createdAt}`,
      `DTSTART;VALUE=DATE:${entry.date.replace(/-/g, "")}`,
      `DTEND;VALUE=DATE:${calendarDayAfter(entry.date).replace(/-/g, "")}`,
      `SUMMARY:${escapeCalendarText(entry.title)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
