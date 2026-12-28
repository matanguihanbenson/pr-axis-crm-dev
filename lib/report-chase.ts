/**
 * The words of the Reports card that tells Ana what to chase today. No
 * database call lives here, so the card and the tests share one copy.
 */

export const REPORT_CHASE = {
  title: "What to chase",
  description:
    "The three invoices that are late the longest and the three quotes that are waiting the longest, with the reminder you can send from here.",
  lateInvoices: "Late invoices",
  quietQuotes: "Quiet quotes",
  empty: "Nothing to chase today.",
  emptyInvoices: "No invoice is past its due day.",
  emptyQuotes: "No quote is waiting for a reply.",
  invoicesLink: "View unpaid invoices",
  quotesLink: "View quotes",
} as const;

export const REPORT_CHASE_ROWS = 3;

/** "Late invoices (4)" for the part heading. */
export function chaseCountHeading(title: string, count: number): string {
  return `${title} (${String(count)})`;
}
