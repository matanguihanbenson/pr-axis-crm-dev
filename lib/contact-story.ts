import { formatDate } from "@/lib/utils/format";

/**
 * The plain words and day grouping for the contact Timeline. Kept free of the
 * database so the server reader, the screen and the tests share one source.
 */

export const CONTACT_STORY_PAGE_SIZE = 20;
export const CONTACT_STORY_MAX_PAGE = 100;
export const CONTACT_STORY_EMPTY = "Nothing has happened with this contact yet.";

export type ContactStoryKind =
  | "quote"
  | "invoice"
  | "payment"
  | "followup"
  | "file"
  | "deal"
  | "note";

export type ContactStoryEntry = {
  key: string;
  kind: ContactStoryKind;
  /** The moment it happened, as an ISO date and time. */
  at: string;
  /** One short plain line. The amount sits beside it, not inside it. */
  line: string;
  amountCents: number | null;
  currency: string | null;
  /** The record this row links to, or null when no record matches. */
  href: string | null;
};

export type ContactStoryDayGroup = {
  day: string;
  label: string;
  entries: ContactStoryEntry[];
};

/** The day an instant falls on in the business time zone, as YYYY-MM-DD. */
export function contactStoryDay(at: string, timeZone: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "unknown";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Move a YYYY-MM-DD day by a number of days. */
export function shiftIsoDay(day: string, delta: number): string {
  const parsed = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return day;
  parsed.setUTCDate(parsed.getUTCDate() + delta);
  return parsed.toISOString().slice(0, 10);
}

/** "Today", "Yesterday", then the date. */
export function contactStoryDayLabel(day: string, today: string): string {
  if (day === "unknown") return "Earlier";
  if (day === today) return "Today";
  if (day === shiftIsoDay(today, -1)) return "Yesterday";
  return formatDate(`${day}T12:00:00Z`, "UTC");
}

/** Newest first, with the key as the fixed tie-breaker. */
export function sortContactStory(entries: ContactStoryEntry[]): ContactStoryEntry[] {
  return entries.toSorted((left, right) => {
    const leftAt = Date.parse(left.at);
    const rightAt = Date.parse(right.at);
    const gap = (Number.isNaN(rightAt) ? 0 : rightAt) - (Number.isNaN(leftAt) ? 0 : leftAt);
    if (gap !== 0) return gap;
    return right.key.localeCompare(left.key);
  });
}

/** Group the newest-first rows under their day, keeping the row order. */
export function groupContactStory(
  entries: readonly ContactStoryEntry[],
  timeZone: string,
  today: string,
): ContactStoryDayGroup[] {
  const groups: ContactStoryDayGroup[] = [];
  const byDay = new Map<string, ContactStoryDayGroup>();
  for (const entry of entries) {
    const day = contactStoryDay(entry.at, timeZone);
    let group = byDay.get(day);
    if (!group) {
      group = { day, label: contactStoryDayLabel(day, today), entries: [] };
      byDay.set(day, group);
      groups.push(group);
    }
    group.entries.push(entry);
  }
  return groups;
}

/** The page number and the number of newest rows the server returns. */
export function contactStoryLimit(page: number | undefined): {
  page: number;
  limit: number;
} {
  const safe = Math.max(
    1,
    Math.min(CONTACT_STORY_MAX_PAGE, Math.trunc(Number.isFinite(page) ? (page as number) : 1)),
  );
  return { page: safe, limit: safe * CONTACT_STORY_PAGE_SIZE };
}

export function storyPreview(value: string, limit = 90): string {
  const flat = value.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit - 1).trimEnd()}…`;
}

export const contactStoryLines = {
  quoteSent: (number: string, title: string) =>
    title.trim() ? `Quote ${number} sent: ${title.trim()}` : `Quote ${number} sent`,
  quoteUpdated: (number: string, title: string) =>
    title.trim() ? `Quote ${number} updated: ${title.trim()}` : `Quote ${number} updated`,
  quoteAnswer: (number: string, answer: "accepted" | "declined", title: string) =>
    title.trim()
      ? `Quote ${number} ${answer}: ${title.trim()}`
      : `Quote ${number} ${answer}`,
  invoiceCreated: (number: string) => `Invoice ${number} created`,
  invoiceUpdated: (number: string) => `Invoice ${number} updated`,
  invoiceRepeated: (number: string) => `Repeat draft invoice ${number} created`,
  invoiceSent: (number: string) => `Invoice ${number} sent`,
  invoiceReminder: (number: string) => `Reminder sent for invoice ${number}`,
  payment: (invoiceNumber: string) => `Payment received on invoice ${invoiceNumber}`,
  followUpSent: (subject: string) => `Follow-up sent: ${subject}`,
  followUpDone: (title: string) => `Follow-up done: ${title}`,
  fileAdded: (name: string) => `File added: ${name}`,
  dealMoved: (title: string, stageName: string) => `Deal moved to ${stageName}: ${title}`,
  noteAdded: (preview: string) => `Note added: ${preview}`,
  leadAdded: (name: string) => `Lead added: ${name}`,
  formSubmitted: (name: string) => `Website form submitted by ${name}`,
} as const;

/** Which activity log actions the Timeline reads, and what each one says. */
export const CONTACT_STORY_ACTIONS = [
  "lead.created",
  "form.submitted",
  "quote.updated",
  "quote.accepted",
  "quote.declined",
  "invoice.created",
  "invoice.updated",
  "invoice.repeated",
  "invoice.sent",
  "invoice.reminded",
  "payment.recorded",
] as const;

export type ContactStoryAction = (typeof CONTACT_STORY_ACTIONS)[number];
