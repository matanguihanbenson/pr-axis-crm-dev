/**
 * The reader behind the customer's invoice sheet. The page and the printed
 * page read this one shape, so the sheet can never show a line the page does
 * not.
 */

import type { CustomerInvoiceTokenView } from "@/lib/db/customer-invoice-links";
import {
  INVOICE_PUBLIC,
  INVOICE_SHEET,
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

export type InvoiceSheet = {
  businessName: string;
  number: string;
  personName: string | null;
  issueDateWords: string;
  dueDateWords: string;
  lines: InvoiceSheetLine[];
  totalWords: string;
  paidWords: string;
  owedWords: string;
  showBalance: boolean;
  note: string | null;
  message: string;
};

/**
 * One invoice from the token view. An unknown link has no sheet, and a sheet
 * carries exactly the lines the view holds, in their saved order.
 */
export function invoiceSheet(view: CustomerInvoiceTokenView): InvoiceSheet | null {
  if (view.state === "unknown") return null;
  if (!view.businessName || !view.number || !view.dueDate) return null;

  const showBalance = view.paidCents > 0;
  return {
    businessName: view.businessName,
    number: view.number,
    personName: view.personName,
    issueDateWords: view.issueDate ? dateWords(view.issueDate) : "No date",
    dueDateWords: dateWords(view.dueDate),
    lines: view.lines.map((line) => ({
      id: line.id,
      description: line.description,
      quantityWords: quantityWords(line.quantity),
      unitPriceWords: quotePriceWords(line.unitPriceCents, view.currency),
      amountWords: invoiceTotalWords(line.lineTotalCents, view.currency),
    })),
    totalWords: invoiceTotalWords(view.totalCents, view.currency),
    paidWords: invoiceTotalWords(view.paidCents, view.currency),
    owedWords: invoiceTotalWords(view.owedCents, view.currency),
    showBalance,
    note: view.note,
    message: view.state === "paid" ? INVOICE_PUBLIC.paid : INVOICE_PUBLIC.billed,
  };
}

export { INVOICE_SHEET };
