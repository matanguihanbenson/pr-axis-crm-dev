import { invoiceMoneyWords } from "@/lib/invoice-words";

export const MONEY = {
  title: "Money",
  invoices: "Invoices",
  stillOwed: "Still owed",
  unpaidInvoices: "Unpaid invoices",
  pastDue: "Past the due day",
  paidLast30: "Paid last 30 days",
  none: "None",
  sendInvoice: "Send an invoice",
  openInvoices: "Open invoices",
  nothingUnpaid: "Nothing is unpaid right now.",
  noInvoices: "No invoices have been made yet.",
  noCustomer: "No customer",
  infoTitle: "Money",
  infoBody:
    "Money counts sent invoices that still have a balance. Draft, paid and void invoices are not counted as owed. Paid last 30 days adds the payments you recorded in the last 30 days.",
} as const;

export function invoiceCountWords(count: number): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? "invoice" : "invoices"}`;
}

export function daysLate(today: string, dueDate: string): number {
  const todayMs = Date.parse(`${today}T00:00:00.000Z`);
  const dueMs = Date.parse(`${dueDate}T00:00:00.000Z`);
  if (!Number.isFinite(todayMs) || !Number.isFinite(dueMs)) return 0;
  return Math.max(0, Math.round((todayMs - dueMs) / 86_400_000));
}

export function daysLateWords(days: number): string {
  return `${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"} late`;
}

export function pastDueAmountWords(
  cents: number,
  count: number,
  currency: string | null,
): string {
  return count === 0 ? MONEY.none : invoiceMoneyWords(cents, currency);
}

export function companyMoneyWords(
  owedCents: number,
  owedCount: number,
  hasInvoices: boolean,
  currency: string | null,
): string {
  if (owedCents > 0) {
    return `${invoiceMoneyWords(owedCents, currency)} still owed across ${invoiceCountWords(owedCount)}.`;
  }
  return hasInvoices ? "Nothing is owed on this company's invoices." : "No invoices for this company yet.";
}
