/** Shared with the Billing group, which is a client component. */

export type InvoiceStatus = "paid" | "unpaid" | "overdue";

export type Invoice = {
  id: string;
  number: string;
  amount: number;
  currency: string;
  status: InvoiceStatus;
  due_date: string;
  paid_at: string | null;
  payment_method: string | null;
  note: string | null;
  created_at: string;
};

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  paid: "Paid",
  unpaid: "Unpaid",
  overdue: "Overdue",
};

export const INVOICE_TONE = { paid: "ok", unpaid: "warn", overdue: "danger" } as const;

/**
 * No tenant has a Stripe billing customer yet: the schema stores the Stripe
 * credential, not a customer id. The portal needs that customer, so the button
 * stays off until a customer is recorded for the tenant and this becomes real.
 */
export const BILLING_CUSTOMER_AVAILABLE = false;

export const PAYMENT_METHODS = ["Bank transfer", "Cash", "Other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function formatAmount(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}
