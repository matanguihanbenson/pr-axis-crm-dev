/**
 * The words and the small rules for the Follow-ups page: one line for each
 * group, one summary line, and the quiet-day count for a deal.
 */

export const FOLLOW_UPS_EMPTY = {
  page: "Nothing is overdue right now.",
  pageHint:
    "Follow-ups fill up as invoices pass their due day, quotes wait for an answer, deals go quiet for 14 days, and tasks come due.",
  invoices: "No invoice is past its due day.",
  quotes: "No quote is waiting for a reply.",
  deals: "No deal has been quiet for 14 days.",
  tasks: "No task is due today or late.",
} as const;

export const FOLLOW_UPS_TITLES = {
  invoices: "Invoices past their due day",
  quotes: "Quotes waiting on a reply",
  deals: "Deals with no activity for 14 days",
  tasks: "Tasks due today or overdue",
} as const;

export const FOLLOW_UPS_QUIET_DAYS = 14;

export const FOLLOW_UPS_SUMMARY_LEAD = "What needs you today";

/** "4 things need you today: $2,400 owed on 3 late invoices, 2 quotes waiting." */
export function followUpsSummary(input: {
  invoices: number;
  owedWords: string;
  quotes: number;
  deals: number;
  tasks: number;
}): string {
  const count = input.invoices + input.quotes + input.deals + input.tasks;
  if (count === 0) return FOLLOW_UPS_EMPTY.page;
  const things = count === 1 ? "1 thing needs you today" : `${count} things need you today`;
  const parts: string[] = [];
  if (input.invoices > 0) {
    parts.push(
      `${input.owedWords} owed on ${input.invoices === 1 ? "1 late invoice" : `${input.invoices} late invoices`}`,
    );
  }
  if (input.quotes > 0) parts.push(input.quotes === 1 ? "1 quote waiting" : `${input.quotes} quotes waiting`);
  if (input.deals > 0) parts.push(input.deals === 1 ? "1 quiet deal" : `${input.deals} quiet deals`);
  if (input.tasks > 0) parts.push(input.tasks === 1 ? "1 task due" : `${input.tasks} tasks due`);
  return `${things}: ${parts.join(", ")}.`;
}

/** "3 days late", "1 day late", "Due today". */
export function daysLateWords(days: number): string {
  if (days <= 0) return "Due today";
  return days === 1 ? "1 day late" : `${days} days late`;
}

/** "Quiet 21 days". */
export function quietDaysWords(days: number): string {
  return days === 1 ? "Quiet 1 day" : `Quiet ${days} days`;
}

/** "Waiting 9 days", the line a sent quote shows while it waits. */
export function quoteWaitWords(sentAt: string | null, today: string): string {
  const sentDay = sentAt ? sentAt.slice(0, 10) : today;
  const days = daysBetween(sentDay, today);
  if (days <= 0) return "Sent today";
  return days === 1 ? "Waiting 1 day" : `Waiting ${days} days`;
}

/** "Invoices in EUR are not counted." */
export function otherCurrencyLine(codes: readonly string[]): string | null {
  const list = codes.filter((code) => code.length > 0);
  if (list.length === 0) return null;
  if (list.length === 1) return `Invoices in ${list[0]} are not counted.`;
  return `Invoices in ${list.slice(0, -1).join(", ")} and ${list.at(-1)} are not counted.`;
}

/** Whole days between two calendar days, later one first. */
export function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86_400_000);
}
