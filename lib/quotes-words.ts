/**
 * The quote copy and the sums, with no database call, so the form and the reader
 * show the same words and the same total.
 */

import { priceWords } from "@/lib/services-words";

export type QuoteStatus = "draft" | "sent" | "accepted" | "declined" | "expired";

export type QuoteAnswerSource = "owner" | "customer";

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
  expired: boolean;
  answered: boolean;
  answerSource: QuoteAnswerSource | null;
  answeredAt: string | null;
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

export const QUOTE_SEND = {
  press: "Send to customer",
  again: "Send again",
  sent: "The quote is sent to the customer. The link works once.",
  noEmail: "This person has no email address. Add one before you send.",
  answered: "The customer already answered this quote. It cannot be sent again.",
  closed: "This quote is closed. Make a new quote to send again.",
  failed: "The quote did not send. Try again in a minute.",
} as const;

/** The sheet a customer keeps, on screen and on paper. */
export const QUOTE_SHEET = {
  print: "Print or save this quote",
  open: "Open",
  accepted: "Accepted",
  declined: "Declined",
  expired: "Expired",
  quoteDate: "Quote date",
  validUntil: "Valid until",
  customer: "Customer",
  status: "Status",
  work: "Work",
  quantity: "Quantity",
  unitPrice: "Unit price",
  amount: "Amount",
  total: "Total",
} as const;

export const QUOTE_ANSWERED = {
  customerNote:
    "The customer answered this quote. The accepted and declined buttons are closed so their answer stands.",
  ownerNote: "You answered this quote. You can still change it here.",
  closed: "The customer already answered this quote. Their answer cannot be changed here.",
} as const;

/** The customer's side of the link, kept short and free of promises. */
export const QUOTE_CUSTOMER = {
  accept: "Accept this quote",
  decline: "This is not right for me",
  invalid: "This link is not valid. Ask the business to send a new one.",
  used: "This quote has already been answered. Ask the business if you need a new one.",
  accepted: "Thank you. Your answer is saved. The business will see it and get in touch.",
  declined: "Thank you. Your answer is saved. The business will not go ahead with this quote.",
  ended: (dateWords: string) =>
    `This quote ended on ${dateWords}. Make a new one if the customer still wants it.`,
} as const;

/** A quote's end date holds through the whole of that day. */
export function quoteEnded(validUntil: string | null, today: string): boolean {
  if (!validUntil) return false;
  return validUntil < today;
}

export type QuoteView = { status: QuoteStatus; statusWords: string; expired: boolean };

/**
 * The status a quote reads as. An answer from either side stands, because the
 * customer may answer a quote on its last day. A quote that no one answered and
 * whose end date has passed reads Expired, read from the date and never stored.
 */
export function quoteView(
  status: QuoteStatus,
  validUntil: string | null,
  today: string,
  answerSource: QuoteAnswerSource | null,
): QuoteView {
  // A send is not an answer. Only accepted or declined means someone answered.
  const answered = status === "accepted" || status === "declined";
  if (!answered && quoteEnded(validUntil, today)) {
    return { status: "expired", statusWords: QUOTE_STATUS.expired, expired: true };
  }
  return {
    status,
    statusWords: QUOTE_STATUS[status],
    expired: status === "expired",
  };
}

/** A quote is closed when it is answered or past its end date. */
export function quoteClosed(
  status: QuoteStatus,
  validUntil: string | null,
  today: string,
  answerSource: QuoteAnswerSource | null,
): boolean {
  const view = quoteView(status, validUntil, today, answerSource);
  const answered = status === "accepted" || status === "declined";
  return view.expired || answered || status === "expired";
}

/** The date alone, for a sentence that already says what it means. */
export function dateWords(validUntil: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${validUntil}T12:00:00Z`));
}

/** The day of an instant in the business's own time zone. */
export function dayWords(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(new Date(instant));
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
