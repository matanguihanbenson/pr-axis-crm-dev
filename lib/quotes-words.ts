/**
 * The quote copy and the sums, with no database call, so the form and the reader
 * show the same words and the same total.
 */

import { priceWords } from "@/lib/services-words";

export type QuoteStatus = "draft" | "sent" | "accepted" | "declined" | "expired";

export const QUOTE_STATUS: Record<QuoteStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  declined: "Declined",
  expired: "Expired",
};

export type QuoteLineInput = {
  description: string;
  quantity: number;
  unitPriceCents: number;
};

export type QuoteLineView = QuoteLineInput & {
  id: string;
  position: number;
  lineTotalCents: number;
};

export type QuoteSummary = {
  id: string;
  number: string;
  title: string;
  contactName: string | null;
  status: QuoteStatus;
  statusWords: string;
  totalCents: number;
  validUntil: string | null;
};

export type QuoteDetail = QuoteSummary & {
  serviceName: string | null;
  note: string | null;
  sentAt: string | null;
  decidedAt: string | null;
  lines: QuoteLineView[];
};

export const QUOTE_EMPTY = {
  list: "No quote is made yet. A quote tells a customer what a job costs before you start it. Press New quote to make the first one.",
  lines: "No line on this quote yet.",
} as const;

export const QUOTE_REFUSED = {
  noLine: "Add one line before you save the quote.",
  noDescription: "Give each line a name, such as the work you will do.",
  noTitle: "Add a title for the quote.",
  badQuantity: "Type a quantity of 1 or more.",
  badPrice: "Type a price like 25.00. Use 0 for free work.",
  noPerson: "That person is not in this business.",
  noService: "That service is not in this business.",
  notFound: "That quote is not in this business.",
} as const;

export const QUOTE_STATUS_SENTENCE: Record<"sent" | "accepted" | "declined", string> = {
  sent: "Saved. The quote is marked sent.",
  accepted: "Saved. The quote is marked accepted.",
  declined: "Saved. The quote is marked declined.",
};

/** A quantity without trailing zeros: 1.5, 1.25, 2. */
export function quantityWords(quantity: number): string {
  return String(Number(quantity));
}

export function lineTotalCents(quantity: number, unitPriceCents: number): number {
  return Math.round(Number(quantity) * unitPriceCents);
}

export function quoteTotalCents(lines: ReadonlyArray<QuoteLineInput>): number {
  return lines.reduce((sum, line) => sum + lineTotalCents(line.quantity, line.unitPriceCents), 0);
}

/** A unit price reads "Free" at zero, the way a service price does. */
export function quotePriceWords(cents: number, currency: string | null): string {
  return priceWords(cents, currency);
}

export function quoteTotalWords(totalCents: number, currency: string | null): string {
  return priceWords(totalCents, currency);
}

export function validUntilWords(validUntil: string | null): string {
  if (!validUntil) return "No end date";
  return `Valid until ${new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${validUntil}T12:00:00Z`))}`;
}
