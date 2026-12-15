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
  list: "No invoice is made yet. Open an accepted quote and press Make an invoice.",
  filtered: "Choose another state or open all invoices.",
  lines: "No lines are on this invoice.",
};

export const INVOICE_MAKE = {
  press: "Make an invoice",
  toast: "Invoice made",
  detail: "The invoice is open as a draft.",
  failed: "The invoice was not made. Try again.",
};

export const INVOICE_REFUSED = {
  notFound: "That invoice is not in this business.",
  quoteNotFound: "That quote is not in this business.",
  onlyAccepted: "Only an accepted quote can become an invoice.",
  closed: "A paid or void invoice cannot change.",
  failed: "The invoice was not saved. Try again.",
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

export const INVOICE_PAYMENT_NOTE =
  "The app does not take money. Mark as paid only records what you tell it.";

export const INVOICE_SEND = {
  press: "Send this invoice",
  sending: "Sending",
  sent: "Invoice sent. The customer has the link.",
  failed: "The invoice was not sent. Try again.",
  noEmail: "This customer has no email address. Add one before you send.",
  notDraft: "Only a draft invoice can be sent.",
  alreadySent: "This invoice has already been sent.",
  closed: "This invoice is closed and cannot be sent.",
  note: "This emails the customer a link to read the invoice and marks it sent.",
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
} as const;

export const INVOICE_PUBLIC = {
  title: "Your invoice",
  unavailable: "The invoice page is not available right now.",
  cancelled: "This invoice was cancelled. You do not need to pay it.",
  billed: "This is what you were billed. Contact the business to pay.",
  paid: "This invoice is paid. Thank you.",
  print: "Print or save this invoice",
} as const;

export const INVOICE_CLOSED = {
  paid: "This invoice is paid. It cannot change.",
  void: "This invoice is void. It cannot change.",
};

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
