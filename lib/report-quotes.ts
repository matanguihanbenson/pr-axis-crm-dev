import { invoiceMoneyWords } from "@/lib/invoice-words";

/**
 * The one statement of how a sent quote is judged. A quote counts on the day it
 * was sent, in the business day, and only when it left draft. Accepted means the
 * client said yes, and a quote that became an invoice counts as accepted.
 */
export const QUOTE_SENT_RULE = {
  words:
    "A quote counts on the day it was sent, in your business time zone. Drafts do not count. Accepted means the client said yes, and a quote that became an invoice counts as accepted.",
} as const;

export const REPORT_QUOTE_WIN = {
  title: "How many quotes you win",
  description: `Quotes you sent in this range, how many were accepted, and the value still waiting on a reply. ${QUOTE_SENT_RULE.words}`,
  empty: "No quotes were sent in this range.",
  noWaiting: "No quote is waiting on a reply.",
  sent: "Quotes sent",
  accepted: "Accepted",
  waiting: "Waiting on a reply",
} as const;

export function quoteWinRatePercent(acceptedCount: number, sentCount: number): number | null {
  if (sentCount <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((acceptedCount / sentCount) * 100)));
}

/** "4 of 10 accepted, 40%" with the counts beside the rate. */
export function quoteWinWords(acceptedCount: number, sentCount: number): string {
  const rate = quoteWinRatePercent(acceptedCount, sentCount) ?? 0;
  return `${acceptedCount.toLocaleString("en-US")} of ${sentCount.toLocaleString("en-US")} accepted, ${rate}%`;
}

/** "$2,400 waiting on a reply from 3 quotes". */
export function quoteWaitingWords(
  cents: number,
  count: number,
  currency: string | null,
): string {
  const quotes = count === 1 ? "1 quote" : `${count.toLocaleString("en-US")} quotes`;
  return `${invoiceMoneyWords(cents, currency)} waiting on a reply from ${quotes}`;
}
