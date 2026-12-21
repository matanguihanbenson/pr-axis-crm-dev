/**
 * The rules and the words of the draft invoice editor. The form, the server
 * action and the tests share this module, so the total, the checks and the
 * refusal lines live in one place.
 */

import { lineTotalCents } from "@/lib/quotes-words";

export const INVOICE_EDIT = {
  press: "Edit invoice",
  pageTitle: "Edit invoice",
  title: "Edit draft invoice",
  description: "Change the note, the dates and the lines. The total follows the lines and is worked out on the server.",
  noteLabel: "Note",
  noteHint: "The message the client reads on the invoice.",
  issueLabel: "Issue date",
  dueLabel: "Due date",
  linesTitle: "Lines",
  linesDescription: "Each line is one piece of work. The total follows the lines.",
  addLine: "Add line",
  save: "Save invoice",
  saving: "Saving the invoice...",
  saved: "Invoice saved",
  notSavedTitle: "Not saved",
  back: "Back to invoice",
  refusals: {
    notDraft: "Only a draft invoice can change. Sent, paid and void invoices stay as they are.",
    role: "Only the owner can edit an invoice.",
    stale: "This invoice changed. Reload and try again.",
    noLines: "An invoice needs at least one line.",
    badPrice: "A unit price must be a number with up to two decimals, such as 25.00.",
    badQuantity: "A quantity must be more than zero.",
    noDescription: "Every line needs a description.",
    badDates: "Check the issue date and the due date.",
    longNote: "The note is too long. Keep it under 2,000 characters.",
    notSaved: "The invoice did not save. Reload the page and try again.",
  },
} as const;

export type InvoiceDraftLine = {
  description: string;
  quantity: number;
  unitPriceCents: number;
};

/** The server total in cents: each line rounded half up, then summed. */
export function invoiceDraftTotalCents(lines: ReadonlyArray<InvoiceDraftLine>): number {
  return lines.reduce((sum, line) => sum + lineTotalCents(line.quantity, line.unitPriceCents), 0);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type InvoiceDraftInput = {
  note: string | null;
  issueDate: string;
  dueDate: string;
  lines: InvoiceDraftLine[];
};

/**
 * The plain checks before a write. An empty line list, a bad price, a bad
 * quantity, a missing description, a bad date and a long note are refused here;
 * the database repeats the draft, business and stale checks.
 */
export function invoiceDraftCheck(input: {
  note: string | null;
  issueDate: string;
  dueDate: string;
  lines: Array<{ description: string; quantity: number; unitPriceCents: number; priceOk?: boolean }>;
}): string | null {
  if ((input.note ?? "").length > 2000) return INVOICE_EDIT.refusals.longNote;
  if (!DATE.test(input.issueDate) || !DATE.test(input.dueDate)) return INVOICE_EDIT.refusals.badDates;
  if (input.lines.length === 0) return INVOICE_EDIT.refusals.noLines;
  if (input.lines.some((line) => !line.description.trim())) return INVOICE_EDIT.refusals.noDescription;
  if (input.lines.some((line) => line.priceOk === false)) return INVOICE_EDIT.refusals.badPrice;
  if (input.lines.some((line) => !Number.isFinite(line.quantity) || line.quantity <= 0)) {
    return INVOICE_EDIT.refusals.badQuantity;
  }
  if (input.lines.some((line) => !Number.isInteger(line.unitPriceCents) || line.unitPriceCents < 0)) {
    return INVOICE_EDIT.refusals.badPrice;
  }
  return null;
}

export function invoiceEditRefusal(input: {
  state: string | null;
  isOwner: boolean;
}): string | null {
  if (!input.isOwner) return INVOICE_EDIT.refusals.role;
  if (!input.state || input.state !== "draft") return INVOICE_EDIT.refusals.notDraft;
  return null;
}

/** The stale line when a page loaded one version and the row now holds another. */
export function staleUpdatedAt(
  loaded: string | null | undefined,
  current: string | null | undefined,
): boolean {
  if (!loaded || !current) return false;
  return Date.parse(loaded) !== Date.parse(current);
}
