/**
 * The reader behind the customer's invoice sheet. The page and the printed
 * page read this one shape, so the sheet can never show a line the page does
 * not.
 */

import type { CustomerInvoiceTokenView } from "@/lib/db/customer-invoice-links";
import {
  INVOICE_PUBLIC,
  INVOICE_SHEET,
  invoiceDueWords,
  invoiceOverdueDays,
  invoiceTotalWords,
} from "@/lib/invoice-words";
import {
  dateWords,
  quantityWords,
  quotePriceWords,
} from "@/lib/quotes-words";

export type InvoiceSheetLine = {
  id: string;
  description: string;
  quantityWords: string;
  unitPriceWords: string;
  amountWords: string;
};

export type InvoiceSheetPayment = {
  key: string;
  paidOnWords: string;
  amountWords: string;
  balanceWords: string;
};

export type InvoiceSheet = {
  businessName: string;
  logoUrl: string | null;
  paymentInstructions: string | null;
  number: string;
  personName: string | null;
  issueDateWords: string;
  dueDateWords: string;
  dueWords: string;
  isPaid: boolean;
  lines: InvoiceSheetLine[];
  totalWords: string;
  paidWords: string;
  owedWords: string;
  showBalance: boolean;
  payments: InvoiceSheetPayment[];
  note: string | null;
  message: string;
  statusLine: string;
};

function dayIn(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/**
 * One invoice from the token view. An unknown link has no sheet, and a sheet
 * carries exactly the lines the view holds, in their saved order.
 */
export function invoiceSheet(
  view: CustomerInvoiceTokenView,
  today?: string,
): InvoiceSheet | null {
  if (view.state === "unknown") return null;
  if (!view.businessName || !view.number || !view.dueDate) return null;

  const isPaid = view.state === "paid";
  const paidCents = isPaid && view.paidCents <= 0 ? view.totalCents : view.paidCents;
  const showBalance = paidCents > 0 || isPaid || (view.payments?.length ?? 0) > 0;
  const day = today ?? dayIn(view.timeZone ?? "Asia/Manila");
  const overdue = !isPaid && view.owedCents > 0 && invoiceOverdueDays(day, view.dueDate) > 0;
  const statusLine = isPaid
    ? INVOICE_PUBLIC.paidStatus
    : overdue
      ? INVOICE_PUBLIC.overdue
      : INVOICE_PUBLIC.waiting;
  const payments = (view.payments ?? []).map((payment, index) => ({
    key: `${payment.paidOn}-${index}`,
    paidOnWords: dateWords(payment.paidOn),
    amountWords: invoiceTotalWords(payment.amountCents, view.currency),
    balanceWords: invoiceTotalWords(
      payment.balanceAfterCents ?? view.owedCents,
      view.currency,
    ),
  }));

  return {
    businessName: view.businessName,
    logoUrl: view.logoUrl ?? null,
    paymentInstructions: view.paymentInstructions ?? null,
    number: view.number,
    personName: view.personName,
    issueDateWords: view.issueDate ? dateWords(view.issueDate) : "No date",
    dueDateWords: dateWords(view.dueDate),
    dueWords: invoiceDueWords(day, view.dueDate, isPaid ? "paid" : "sent", view.owedCents),
    isPaid,
    lines: view.lines.map((line) => ({
      id: line.id,
      description: line.description,
      quantityWords: quantityWords(line.quantity),
      unitPriceWords: quotePriceWords(line.unitPriceCents, view.currency),
      amountWords: invoiceTotalWords(line.lineTotalCents, view.currency),
    })),
    totalWords: invoiceTotalWords(view.totalCents, view.currency),
    paidWords: invoiceTotalWords(paidCents, view.currency),
    owedWords: invoiceTotalWords(view.owedCents, view.currency),
    showBalance,
    payments,
    note: view.note,
    message: isPaid ? INVOICE_PUBLIC.paid : INVOICE_PUBLIC.billed,
    statusLine,
  };
}

export { INVOICE_SHEET };
