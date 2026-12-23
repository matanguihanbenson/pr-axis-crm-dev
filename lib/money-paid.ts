/**
 * One rule for "how much was paid" on one invoice. An invoice marked paid by
 * hand counts as paid in full, because the customer's own invoice page already
 * reads Paid. A recorded part payment counts its own amount. A draft or a void
 * invoice counts nothing. Every screen uses this function; none counts paid its
 * own way.
 */
export type InvoicePaidInput = {
  state: "draft" | "sent" | "paid" | "void";
  totalCents: number;
  paidCents: number;
};

export function invoicePaidCents(invoice: InvoicePaidInput): number {
  if (invoice.state === "draft" || invoice.state === "void") return 0;
  const total = Math.max(0, Math.round(invoice.totalCents));
  const paid = Math.max(0, Math.round(invoice.paidCents));
  if (invoice.state === "paid" && paid < total) return total;
  return paid;
}

/** A hand-marked paid invoice carries no payment row, so it is dated by paid_at. */
export type InvoicePaidDateInput = {
  state: "draft" | "sent" | "paid" | "void";
  paidByPayments: boolean;
  totalCents: number;
  paidCents: number;
  paidAt: string | null;
};

export function handMarkedPaidAt(invoice: InvoicePaidDateInput): string | null {
  if (invoice.state !== "paid" || invoice.paidByPayments) return null;
  if (invoice.paidCents >= invoice.totalCents) return null;
  return invoice.paidAt;
}
