import type { CardMoneyOwed, OpportunityCard } from "@/lib/db/types";
import { invoiceMoneyWords } from "@/lib/invoice-words";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The words a new deal is written with, because `next_action` is never empty.
 * A deal that still carries them has no next step of its own.
 */
export const DEFAULT_NEXT_ACTION = "Review this lead";

export function hasNextStep(card: Pick<OpportunityCard, "next_action">): boolean {
  const action = card.next_action?.trim() ?? "";
  return action.length > 0 && action !== DEFAULT_NEXT_ACTION;
}

/** A deal is "quiet" only once a whole week has passed with no activity. */
export const QUIET_AFTER_DAYS = 7;

/** Whole days between two instants, counted on the UTC calendar day. */
function daysBetween(from: Date, to: Date): number {
  const dayOf = (date: Date) =>
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.round((dayOf(to) - dayOf(from)) / DAY_MS);
}

/** "20 Dec" for a date-only value. Read in UTC so a date never slips a day. */
export function dayMonth(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
}

/** "Closes in 6 days" while it is near, otherwise "Closes 20 Dec". */
export function closeDateLine(date: string | null, now = new Date()): string | null {
  if (!date) return null;
  const days = daysBetween(now, new Date(`${date.slice(0, 10)}T00:00:00Z`));
  if (days === 0) return "Closes today";
  if (days === 1) return "Closes tomorrow";
  if (days > 1 && days <= QUIET_AFTER_DAYS) return `Closes in ${days} days`;
  return `Closes ${dayMonth(date)}`;
}

/** "Due 20 Dec" for the next action's date. */
export function dueLine(date: string | null): string | null {
  return date ? `Due ${dayMonth(date)}` : null;
}

/** Whole days since the last activity, or null when nothing was recorded. */
export function quietDaysLast(at: string | null, now = new Date()): number | null {
  if (!at) return null;
  return Math.max(0, Math.floor((now.getTime() - new Date(at).getTime()) / DAY_MS));
}

/** "Quiet for 9 days", and nothing at all up to a week. */
export function quietLine(days: number | null): string | null {
  if (days === null || days <= QUIET_AFTER_DAYS) return null;
  return `Quiet for ${days} days`;
}

/** Examples: "Last spoke today", "Last spoke 3 days ago", or "No contact yet". */
export function lastSpokeLine(at: string | null, now = new Date()): string {
  if (!at) return "No contact yet";
  const time = new Date(at).getTime();
  if (Number.isNaN(time)) return "No contact yet";
  const days = Math.max(0, Math.floor((now.getTime() - time) / DAY_MS));
  if (days === 0) return "Last spoke today";
  if (days === 1) return "Last spoke yesterday";
  return `Last spoke ${days} days ago`;
}

/** "$450 owed, oldest 12 days late" when the client has sent invoices with a balance. */
export function owedLine(fact: CardMoneyOwed | null | undefined): string | null {
  if (!fact || fact.owedCents <= 0) return null;
  const owed = `${invoiceMoneyWords(fact.owedCents, fact.currency)} owed`;
  if (fact.oldestDaysLate == null || fact.oldestDaysLate <= 0) return owed;
  return `${owed}, oldest ${fact.oldestDaysLate} ${fact.oldestDaysLate === 1 ? "day" : "days"} late`;
}
