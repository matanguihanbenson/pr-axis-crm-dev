/**
 * The quote copy and the sums, with no database call, so the form and the reader
 * show the same words and the same total.
 */

import { LINKED_RECORD_EMPTY } from "@/lib/linked-record-words";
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

export const QUOTE_STATUS_TONE: Record<
  QuoteStatus,
  "neutral" | "ok" | "warn" | "danger"
> = {
  draft: "neutral",
  sent: "neutral",
  accepted: "ok",
  declined: "danger",
  expired: "warn",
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
  sentAt: string | null;
  expired: boolean;
  answered: boolean;
  answerSource: QuoteAnswerSource | null;
  answeredAt: string | null;
};

export type QuoteDetail = QuoteSummary & {
  contactId: string | null;
  companyId: string | null;
  companyName: string | null;
  createdAt: string;
  updatedAt: string;
  serviceId: string | null;
  serviceName: string | null;
  note: string | null;
  sentAt: string | null;
  decidedAt: string | null;
  signature: { name: string; image: string; signedAt: string } | null;
  lines: QuoteLineView[];
};

export type QuoteFormInitialLine = {
  description: string;
  quantity: string;
  price: string;
};

export type QuoteFormInitial = {
  id: string;
  updatedAt: string;
  title: string;
  person: { id: string; label: string } | null;
  serviceId: string;
  validUntil: string | null;
  note: string;
  lines: QuoteFormInitialLine[];
};

export const QUOTE_EMPTY = {
  list: "No quote is made yet. A quote tells a customer what a job costs before you start it. Press New quote to make the first one.",
  lines: "No line on this quote yet.",
} as const;

export const QUOTE_DETAIL_EMPTY = {
  ...LINKED_RECORD_EMPTY,
  history: "Nothing has happened with this quote yet.",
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
  notDraft: "Only a draft quote can be edited.",
  changed: "This quote changed. Reload and try again.",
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

/** The saved draft, shaped for the one quote form, with lines in their saved order. */
export function quoteFormInitial(quote: QuoteDetail): QuoteFormInitial {
  return {
    id: quote.id,
    updatedAt: quote.updatedAt,
    title: quote.title,
    person:
      quote.contactId && quote.contactName
        ? { id: quote.contactId, label: quote.contactName }
        : null,
    serviceId: quote.serviceId ?? "",
    validUntil: quote.validUntil,
    note: quote.note ?? "",
    lines: quote.lines
      .slice()
      .sort((left, right) => left.position - right.position)
      .map((line) => ({
        description: line.description,
        quantity: quantityWords(line.quantity),
        price: (line.unitPriceCents / 100).toFixed(2),
      })),
  };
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
  newLink: "Make a new link",
  sending: "Sending the quote…",
  sent: "The quote is sent to the customer. The link works once.",
  noEmail: "This person has no email address. Add one before you send.",
  answered: "The customer already answered this quote. It cannot be sent again.",
  closed: "This quote is closed. Make a new quote to send again.",
  changed: "This quote changed before the send. Reload the page and check it, then try again.",
  failed:
    "The quote did not send. Nothing was sent and the quote did not change. Try again, then ask pr-axis.",
} as const;

export const QUOTE_CHASE = {
  press: "Chase it",
  chasing: "Sending the follow-up email…",
  chasingShort: "Chasing…",
  sent: "Follow-up email sent to the customer.",
  notChased: "Not chased",
  sameDay: "This quote was already chased today. Try again tomorrow.",
  answered: "This quote is already answered. It cannot be chased.",
  expired: "This quote has expired. It cannot be chased.",
  notSent: "Only a sent quote can be chased.",
  noEmail: "This person has no email address. Add one before you chase.",
  noLink: "This quote has no link yet. Send the quote to the customer first.",
  changed: "This quote changed before the chase. Reload the page and check it, then try again.",
  failed:
    "The follow-up email did not send. Nothing was sent and the quote did not change. Try again, then ask pr-axis.",
  lastChasedToday: "Last chased today",
  lastChased: (dateWords: string) => `Last chased ${dateWords}`,
} as const;

export const QUOTE_FOLLOW_UP = {
  press: "Send a follow-up",
  sending: "Sending the quote follow-up…",
  sent: "Follow-up email sent to the customer.",
  notSent: "Not sent",
  failed:
    "The follow-up email did not send. Nothing was sent and the quote did not change. Try again, then ask pr-axis.",
  dialogTitle: "Send a follow-up",
  dialogDescription:
    "This is the message the customer will get. It goes out on the quote's own link and lands in this quote's history.",
  send: "Send it",
  reminderPress: "Send a reminder",
  reminderTitle: "Send a reminder",
  reminderConfirm: (number: string, email: string) =>
    `Send a reminder for quote ${number} to ${email}?`,
  reminderNoEmail: "This person has no email address. Add one before you send a reminder.",
} as const;

/** The plain text the follow-up dialog shows before it sends. */
export function quoteFollowUpPreview(input: {
  personName: string | null;
  number: string;
  title: string;
  totalWords: string;
  waitWords: string;
}): string {
  const first = (input.personName ?? "").trim().split(/\s+/)[0] || "there";
  return [
    `Hi ${first},`,
    "",
    `I wanted to follow up on quote ${input.number} for ${input.title}.`,
    `Total: ${input.totalWords}`,
    input.waitWords,
    "",
    "The quote's own link is added when this sends, so you can open it and answer.",
    "",
    "Thank you,",
  ].join("\n");
}

export const QUOTE_COPY = {
  press: "Make a copy",
  toast: "Quote copied",
  detail: "The copy is a new draft.",
  failed: "The quote was not copied. Try again.",
} as const;

export const QUOTE_NUDGE = {
  chip: "Needs a nudge",
  empty: "Nothing is waiting on you. Every quote is answered or still in time.",
  pastDay: (days: number) => `Past the valid-until day, ${days} ${days === 1 ? "day" : "days"}.`,
  sentNoAnswer: (days: number) =>
    `Sent ${days} ${days === 1 ? "day" : "days"} ago, no answer.`,
} as const;

export const QUOTE_WAITING = {
  notSent: "Not sent",
  expired: "Expired",
  sentToday: "Sent today",
  sentAgo: (days: number) => `Sent ${days} ${days === 1 ? "day" : "days"} ago`,
  accepted: (dateWords: string) => `Accepted ${dateWords}`,
  declined: (dateWords: string) => `Declined ${dateWords}`,
  acceptedOnly: "Accepted",
  declinedOnly: "Declined",
} as const;

export type QuoteNudge = { kind: "past" | "sent"; days: number; words: string };

export function dayInZone(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));
}

function dayGap(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

/** The quiet row line that says when the quote was last chased. */
export function quoteChasedWords(
  lastChasedAt: string,
  today: string,
  timeZone: string,
): string {
  if (dayInZone(lastChasedAt, timeZone) === today) return QUOTE_CHASE.lastChasedToday;
  return QUOTE_CHASE.lastChased(dayWords(lastChasedAt, timeZone));
}

/** The muted line on a quote row that says where the wait stands. */
export function quoteWaitingWords(input: {
  status: QuoteStatus;
  sentAt: string | null;
  answeredAt: string | null;
  today: string;
  timeZone: string;
}): string {
  if (input.status === "draft") return QUOTE_WAITING.notSent;
  if (input.status === "expired") return QUOTE_WAITING.expired;
  if (input.status === "accepted" || input.status === "declined") {
    if (!input.answeredAt) {
      return input.status === "accepted" ? QUOTE_WAITING.acceptedOnly : QUOTE_WAITING.declinedOnly;
    }
    const answered = dayWords(input.answeredAt, input.timeZone);
    return input.status === "accepted"
      ? QUOTE_WAITING.accepted(answered)
      : QUOTE_WAITING.declined(answered);
  }
  if (!input.sentAt) return QUOTE_STATUS.sent;
  const days = dayGap(dayInZone(input.sentAt, input.timeZone), input.today);
  if (days <= 0) return QUOTE_WAITING.sentToday;
  return QUOTE_WAITING.sentAgo(days);
}

/** The one thing an open quote needs, or null when nothing is waiting. */
export function quoteNudge(input: {
  status: QuoteStatus;
  validUntil: string | null;
  sentAt: string | null;
  today: string;
  timeZone: string;
}): QuoteNudge | null {
  if (input.status !== "draft" && input.status !== "sent") return null;
  if (input.validUntil && input.validUntil < input.today) {
    const days = dayGap(input.validUntil, input.today);
    if (days > 0) return { kind: "past", days, words: QUOTE_NUDGE.pastDay(days) };
  }
  if (input.sentAt) {
    const days = dayGap(dayInZone(input.sentAt, input.timeZone), input.today);
    if (days > 3) return { kind: "sent", days, words: QUOTE_NUDGE.sentNoAnswer(days) };
  }
  return null;
}

/** The chip label, or null when there is nothing to nudge. */
export function quoteNudgeChip(count: number): string | null {
  return count > 0 ? `${QUOTE_NUDGE.chip} ${count}` : null;
}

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
  waiting: "This quote is waiting for your answer.",
  unavailable: "This quote is no longer available.",
  answered: "You answered this quote. The business has your answer.",
  endedNotice: "This quote has passed its end date. Ask the business for a new one.",
  accept: "Accept this quote",
  decline: "Not this one",
  confirmAccept: (totalWords: string) => `Accept this quote for ${totalWords}?`,
  confirmDecline: "Decline this quote?",
  yes: "Yes",
  no: "No",
  sending: "Sending your answer...",
  signHeading: "Sign to accept",
  nameLabel: "Your full name",
  signatureLabel: "Your signature",
  signatureHint: "Draw with your finger or the mouse, or type your name instead.",
  useTyped: "Type my name instead",
  useDrawn: "Draw my signature instead",
  clearSignature: "Clear",
  signContinue: "Continue",
  signBack: "Back",
  nameRequired: "Enter your full name to accept this quote.",
  signatureRequired: "Add your signature to accept this quote.",
  signedLine: (name: string, dateWords: string) => `Signed by ${name} on ${dateWords}`,
  signedHeading: "Accepted by",
  thanks: (businessName: string) => `Thank you. Your answer is with ${businessName}.`,
  saveFailed: "Your answer was not saved. Try again.",
  invalid: "This quote is not available.",
  used: "This quote has already been answered. Ask the business if you need a new one.",
  endedAnswer: "This quote has ended. Ask the business for a new one.",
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
