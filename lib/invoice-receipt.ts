import { invoiceMoneyWords, type CustomerInvoiceState } from "@/lib/invoice-words";

/**
 * The words and the rules for a receipt on a paid invoice. A receipt goes out
 * only on an invoice that is fully paid, and only to a role that can send.
 * Nothing on the invoice changes when it goes.
 */
export const INVOICE_RECEIPT = {
  press: "Send a receipt",
  title: "Send a receipt",
  confirmLabel: "Send receipt",
  sending: "Sending the receipt",
  sendingToast: "Sending the receipt...",
  sent: "Receipt sent",
  notSent: "Not sent",
  failed: "Nothing was sent. The invoice was not changed. Try again.",
  notFound: "That invoice was not found in this business.",
  notPaid: "A receipt goes only on a paid invoice.",
  voided: "This invoice is cancelled. A receipt goes only on a paid invoice.",
  noEmail: "This client has no email. Add an email first, then send the receipt.",
  openContact: "Open the client",
  paused: "Email sending is paused for this business. Nothing was sent.",
  refused: "The mail provider did not take the message. Nothing was sent.",
  usedUp: "The email allowance for this month is used up. Nothing was sent.",
} as const;

/** A receipt goes only on a paid invoice. */
export function canSendReceipt(
  state: CustomerInvoiceState,
  canWrite: boolean,
): boolean {
  return canWrite && state === "paid";
}

/** The confirm names the client email and the invoice number. */
export function receiptConfirmText(number: string, email: string): string {
  return `Send a receipt for invoice ${number} to ${email}?`;
}

/** What the receipt calls the total paid: the payments, or the invoice total. */
export function receiptPaidCents(paidCents: number, totalCents: number): number {
  return paidCents > 0 ? paidCents : Math.max(totalCents, 0);
}

export function receiptPaidWords(
  paidCents: number,
  totalCents: number,
  currency: string | null,
): string {
  return invoiceMoneyWords(receiptPaidCents(paidCents, totalCents), currency);
}

export function receiptSentDetail(email: string): string {
  return `The receipt went to ${email}.`;
}
