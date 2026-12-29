import { LINKED_RECORD_EMPTY } from "@/lib/linked-record-words";

export const INVOICE_STATES = ["draft", "sent", "paid", "void"] as const;

export type CustomerInvoiceState = (typeof INVOICE_STATES)[number];

export const INVOICE_STATE: Record<CustomerInvoiceState, string> = {
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  void: "Void",
};

export const INVOICE_STATE_TONE: Record<CustomerInvoiceState, "neutral" | "ok" | "warn" | "danger"> = {
  draft: "neutral",
  sent: "warn",
  paid: "ok",
  void: "danger",
};

export const INVOICE_EMPTY = {
  list: "Open an accepted quote and press Make an invoice.",
  filtered: "Choose another status or open all invoices.",
  lines: "No lines are on this invoice.",
};

export const INVOICE_DETAIL_EMPTY = {
  ...LINKED_RECORD_EMPTY,
  quote: "No quote linked yet.",
  history: "Nothing has happened with this invoice yet.",
} as const;

export const INVOICE_TIMELINE = {
  title: "What happened with this invoice",
  description: "The invoice's own events, newest first.",
  draft: "Draft",
  draftNothing: "Nothing has happened with this invoice yet.",
  sent: "Sent",
  reminder: "Reminder sent",
  paid: "Paid",
  partPaid: "Part paid",
  refunded: "Refunded",
  cancelled: "Cancelled",
  byYou: "by you",
  by: (name: string) => `by ${name}`,
  dueDay: (day: string) => `for the ${day} due day`,
  seeAll: (count: number) => `See all ${count} events`,
} as const;

export const INVOICE_MAKE = {
  press: "Make an invoice",
  making: "Making",
  loading: "Making the invoice...",
  toast: "Invoice made",
  detail: "The invoice is open as a draft.",
  failed: "The invoice was not made. Try again.",
  confirmTitle: "Make an invoice?",
  confirm: "This quote has not been accepted yet. Make an invoice anyway?",
  confirmPress: "Make an invoice",
  existing: "This quote already has an invoice.",
  made: (number: string) => `Invoice made: ${number}.`,
};

export const INVOICE_REFUSED = {
  notFound: "That invoice is not in this business.",
  quoteNotFound: "That quote is not in this business.",
  declined: "A declined quote cannot become an invoice.",
  notAccepted: "Only an accepted or sent quote can become an invoice.",
  onlyAccepted: "Only an accepted quote can become an invoice.",
  alreadyInvoiced: "This quote already has an invoice.",
  closed: "A paid or void invoice cannot change.",
  failed: "The invoice was not saved. Try again.",
  readOnly: "This business is read-only until a slot is added. Add a slot before making an invoice.",
  setup: "This business is missing a setting the invoice needs. Ask pr-axis to check the business setup.",
  numbering: "The next invoice number is already in use. Ask pr-axis to check the invoice numbering.",
  badDates: "The invoice dates are not valid. Reload the quote page before making the invoice.",
  notReadable: "The invoice was made, but it could not be opened. Ask pr-axis to check the invoice access settings.",
};

export const INVOICE_PRESS = {
  sent: "Mark as sent",
  paid: "Mark as paid",
  void: "Void this invoice",
};

export const INVOICE_PRESS_NOTE = {
  sent: "This records that the invoice went to the customer. It stays open for payment.",
  paid: "This records that you were paid. It does not take money.",
  void: "This closes the invoice and keeps it in the list. A void invoice cannot go back.",
};

export const INVOICE_PRESS_LOADING = {
  sent: "Marking the invoice sent...",
  paid: "Marking the invoice paid...",
  void: "Voiding the invoice...",
} as const;

export const INVOICE_ACTIONS = {
  title: "Actions",
  description: "Send the invoice, mark its state, record a payment or send a reminder.",
} as const;

export const INVOICE_PAYMENT_NOTE =
  "The app does not take money. Mark as paid only records what you tell it.";

export const INVOICE_SEND = {
  press: "Send this invoice",
  sending: "Sending",
  sendingToast: "Sending the invoice...",
  sent: "Invoice sent. The customer has the link.",
  failed: "The invoice was not sent. Try again.",
  noEmail: "This customer has no email address. Add one before you send.",
  notDraft: "Only a draft invoice can be sent.",
  alreadySent: "This invoice has already been sent.",
  closed: "This invoice is closed and cannot be sent.",
  note: "This emails the customer a link to read the invoice and marks it sent.",
  pdfPlanLine: "PDF attachments come with Growth and up. This invoice sends without the PDF.",
} as const;

export const INVOICE_SHEET = {
  invoiceNumber: "Invoice number",
  issueDay: "Issue day",
  dueDay: "Due day",
  customer: "Customer",
  work: "Work",
  quantity: "Quantity",
  unitPrice: "Unit price",
  amount: "Amount",
  total: "Total",
  totalBilled: "Total billed",
  paid: "Paid",
  stillOwed: "Still owed",
} as const;

export const INVOICE_PUBLIC = {
  title: "Your invoice",
  unavailable: "This invoice is no longer available.",
  cancelled: "This invoice was cancelled. You do not need to pay it.",
  billed: "This is what you were billed. Contact the business to pay.",
  paid: "This invoice is paid. Thank you.",
  waiting: "This invoice is waiting for payment.",
  paidStatus: "This invoice is paid.",
  overdue: "This invoice is overdue.",
  print: "Print or save this invoice",
  howToPay: "How to pay",
  reference: (number: string) => `Use ${number} as the payment reference.`,
  copyDetails: "Copy details",
  copying: "Copying details...",
  copied: "Details copied",
  copyFailed: "Copy failed",
  copiedDetail: "Paste the details into your payment app or message.",
  copyFailedDetail: "Select the details and copy them by hand.",
  paymentHistory: "Payment history",
  noPayments: "No payment is recorded on this invoice yet.",
  balanceAfter: (words: string) => `Balance after: ${words}`,
  paidOf: (paid: string, total: string) => `Paid ${paid} of ${total}`,
  paidInFull: "Paid in full",
  sentBy: "This invoice was sent by PR-AXIS CRM.",
} as const;

export const INVOICE_PAY_INSTRUCTIONS = {
  label: "How to pay",
  helper: "Shown on the invoice link and on the invoice page. Leave it empty to hide it.",
  hint: "Up to 600 characters. New lines are kept.",
  placeholder:
    "Bank: BDO 1234 5678, Ana Cruz. GCash: 0917 000 0000. Send the receipt after you pay.",
  maxLength: 600,
  save: "Save how to pay",
  saving: "Saving",
  savingToast: "Saving how to pay...",
  saved: "How to pay saved",
  savedDetail: "The customer sees this on the invoice link when it is set.",
  failed: "The how to pay text was not saved. Try again.",
  tooLong: "How to pay can be up to 600 characters.",
  notSet: "No how to pay text is set yet.",
  ownerOnly: "Only the business owner can change how to pay.",
} as const;

export const INVOICE_CLOSED = {
  paid: "This invoice is paid. It cannot change.",
  void: "This invoice is void. It cannot change.",
};

export const INVOICE_PAYMENT_METHODS = [
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "card", label: "Card" },
  { value: "cash", label: "Cash" },
  { value: "cheque", label: "Cheque" },
  { value: "other", label: "Other" },
] as const;

export type InvoicePaymentMethod = (typeof INVOICE_PAYMENT_METHODS)[number]["value"];

export const INVOICE_PAYMENT_METHOD_LABEL: Record<InvoicePaymentMethod, string> = {
  bank_transfer: "Bank transfer",
  card: "Card",
  cash: "Cash",
  cheque: "Cheque",
  other: "Other",
};

export function normalizeInvoicePaymentMethod(value: string): InvoicePaymentMethod | null {
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (
    key === "bank_transfer" ||
    key === "card" ||
    key === "cash" ||
    key === "cheque" ||
    key === "other"
  ) {
    return key;
  }
  return null;
}

export const INVOICE_PAYMENT = {
  press: "Record a payment",
  title: "Record a payment",
  description: "Record money the customer paid. The app does not take money.",
  amount: "Amount",
  amountHint: (owedWords: string) =>
    `${owedWords} still owed. The amount is filled with what is left.`,
  day: "Day it arrived",
  method: "How it arrived",
  note: "Note (optional)",
  save: "Record payment",
  saving: "Saving",
  recordingToast: "Recording the payment...",
  saved: "Payment recorded",
  savedDetail: "The amount still owed is lower.",
  failed: "The payment was not saved. Try again.",
  zero: "The amount is zero. Enter an amount above zero, up to what is still owed.",
  badNumber: "The amount is not a number. Enter dollars and cents, for example 2500 or 2500.00.",
  above: (owedWords: string) =>
    `That amount is above the ${owedWords} still owed. Enter ${owedWords} or less.`,
  aboveGeneric: "That amount is above what is still owed. Enter the amount still owed or less.",
  paid: "This invoice is paid. A paid invoice takes no more payments.",
  void: "This invoice is void. A void invoice takes no payments.",
  badDay: "Choose the day the payment arrived.",
  badMethod: "Choose how the payment arrived.",
  badNote: "Keep the note to 2000 characters or less.",
  notFound: "That invoice is not in this business.",
  paymentNotFound: "That payment is not in this business.",
  closed: "This invoice is void and takes no payment changes.",
  paymentsTitle: "Payment history",
  paymentsDescription: "Payments recorded on this invoice and what is still owed.",
  recordedBy: (name: string) => `Recorded by ${name}`,
  recorderFallback: "Team member",
  empty: "No payment is recorded yet.",
  remove: "Remove",
  removingToast: "Removing the payment...",
  removeTitle: "Remove this payment?",
  removeConfirm: "Remove payment",
  removed: "Payment removed",
  removeFailed: "The payment was not removed. Try again.",
  removePaidByPayments: (amountWords: string, owedWords: string) =>
    `This removes the ${amountWords} payment. The invoice goes back to Sent and ${owedWords} will still be owed.`,
  removePaidByHand: (amountWords: string) =>
    `This removes the ${amountWords} payment. The invoice stays Paid because it was marked paid by hand.`,
  removeOpen: (amountWords: string, stateWords: string, owedWords: string) =>
    `This removes the ${amountWords} payment. The invoice stays ${stateWords} and ${owedWords} will still be owed.`,
};

export function invoiceAmountInputWords(cents: number): string {
  return (Math.max(0, Math.round(cents)) / 100).toFixed(2);
}

export function parseInvoicePaymentAmount(
  input: string,
  owedCents?: number,
  currency: string | null = null,
): { ok: true; cents: number } | { ok: false; error: string } {
  const trimmed = input.trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(trimmed)) {
    return { ok: false, error: INVOICE_PAYMENT.badNumber };
  }
  const [wholePart, decimalPart = ""] = trimmed.replace(/,/g, "").split(".");
  const cents =
    Number(wholePart) * 100 + Number((decimalPart + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) {
    return { ok: false, error: INVOICE_PAYMENT.badNumber };
  }
  if (cents === 0) {
    return { ok: false, error: INVOICE_PAYMENT.zero };
  }
  if (owedCents !== undefined && cents > owedCents) {
    return { ok: false, error: INVOICE_PAYMENT.above(invoiceMoneyWords(owedCents, currency)) };
  }
  return { ok: true, cents };
}

export function invoicePaidByHand(
  state: CustomerInvoiceState,
  paymentCount: number,
): boolean {
  return state === "paid" && paymentCount === 0;
}

export function invoiceBalanceWords(
  paidCents: number,
  totalCents: number,
  owedCents: number,
  currency: string | null,
  paidByHand = false,
): string {
  const paid = paidByHand ? totalCents : paidCents;
  return `Paid ${invoiceMoneyWords(paid, currency)} of ${invoiceMoneyWords(totalCents, currency)}. ${invoiceMoneyWords(owedCents, currency)} still owed.`;
}

export const INVOICE_SAVED: Record<"sent" | "paid" | "void", string> = {
  sent: "Saved. The invoice is marked sent.",
  paid: "Saved. The invoice is marked paid.",
  void: "Saved. The invoice is void.",
};

export function invoiceMoneyWords(cents: number, currency: string | null): string {
  const code = (currency ?? "USD").toUpperCase() || "USD";
  const whole = cents % 100 === 0;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${code} ${(cents / 100).toFixed(2)}`;
  }
}

export function invoiceTotalWords(cents: number, currency: string | null): string {
  const code = (currency ?? "USD").toUpperCase() || "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${code} ${(cents / 100).toFixed(2)}`;
  }
}

export function invoiceSummaryWords(
  openCount: number,
  openCents: number,
  pastDueCount: number,
  currency: string | null,
): string {
  return `${openCount} open, ${invoiceMoneyWords(openCents, currency)} unpaid. ${pastDueCount} sent past the due day.`;
}

export function invoiceOpen(state: CustomerInvoiceState): boolean {
  return state === "draft" || state === "sent";
}

export function invoiceOverdueDays(today: string, dueDate: string): number {
  const todayAt = Date.parse(`${today}T00:00:00.000Z`);
  const dueAt = Date.parse(`${dueDate}T00:00:00.000Z`);
  if (Number.isNaN(todayAt) || Number.isNaN(dueAt)) return 0;
  return Math.max(0, Math.floor((todayAt - dueAt) / 86_400_000));
}

export function invoiceOverdueWords(days: number): string {
  return days === 1 ? "Overdue by 1 day" : `Overdue by ${days} days`;
}

export function invoiceDueWords(
  today: string,
  dueDate: string,
  state: CustomerInvoiceState,
  owedCents: number,
): string {
  if (state === "paid" || owedCents <= 0) return INVOICE_PUBLIC.paidInFull;
  const todayAt = Date.parse(`${today}T00:00:00.000Z`);
  const dueAt = Date.parse(`${dueDate}T00:00:00.000Z`);
  if (Number.isNaN(todayAt) || Number.isNaN(dueAt)) return "";
  const days = Math.round((dueAt - todayAt) / 86_400_000);
  if (days > 1) return `Due in ${days} days`;
  if (days === 1) return "Due in 1 day";
  if (days === 0) return "Due today";
  return invoiceOverdueWords(-days);
}

export function invoiceOverdueDaysFor(
  state: CustomerInvoiceState,
  dueDate: string,
  owedCents: number,
  today: string,
): number | null {
  if (state !== "sent" || owedCents <= 0) return null;
  const days = invoiceOverdueDays(today, dueDate);
  return days > 0 ? days : null;
}

/**
 * "$400 of $1,000 paid, $600 left" on the row and in the money block.
 * Nothing paid gives no line. A cleared balance says "Paid in full" only when
 * recorded payments cover the total; a hand-marked invoice says so instead.
 */
export function invoicePaidLineWords(input: {
  totalCents: number;
  paidCents: number;
  owedCents: number;
  currency: string | null;
  businessCurrency: string | null;
  isPaid: boolean;
}): string | null {
  if (input.owedCents <= 0) {
    if (input.paidCents > 0) return "Paid in full";
    return input.isPaid ? "Marked paid, no payment recorded" : null;
  }
  if (input.paidCents <= 0) return null;
  const business = input.businessCurrency?.toUpperCase() ?? null;
  const own = input.currency?.toUpperCase() ?? null;
  if (business && own && business !== own) return null;
  return `${invoiceTotalWords(input.paidCents, input.currency)} of ${invoiceTotalWords(input.totalCents, input.currency)} paid, ${invoiceTotalWords(input.owedCents, input.currency)} left`;
}
