/**
 * The reader behind the customer's quote sheet. The page and the printed page
 * read this one shape, so the sheet can never show a line the page does not.
 */

import {
  QUOTE_SHEET,
  dateWords,
  dayWords,
  quantityWords,
  quotePriceWords,
  quoteTotalWords,
  type QuoteLineView,
} from "@/lib/quotes-words";

export type QuoteSheetState = "open" | "accepted" | "declined" | "expired";

export type QuoteSheetSignature = {
  name: string;
  dateWords: string;
  image: string;
};

export type QuoteSheetSource = {
  state: "open" | "used" | "ended" | "unknown";
  answer: QuoteSheetState;
  signature?: { signerName: string; signatureImage: string; acceptedAt: string } | null;
  number: string | null;
  title: string | null;
  businessName: string | null;
  logoUrl?: string | null;
  currency: string | null;
  personName: string | null;
  validUntil: string | null;
  createdAt: string | null;
  decidedAt: string | null;
  timeZone: string | null;
  note: string | null;
  totalCents: number;
  lines: QuoteLineView[];
};

export type QuoteSheetLine = {
  id: string;
  description: string;
  quantityWords: string;
  unitPriceWords: string;
  amountWords: string;
};

export type QuoteSheet = {
  businessName: string;
  logoUrl: string | null;
  number: string;
  title: string;
  personName: string | null;
  quoteDateWords: string;
  validUntilDate: string;
  stateWords: string;
  stateLine: string;
  lines: QuoteSheetLine[];
  totalWords: string;
  note: string | null;
  signature: QuoteSheetSignature | null;
};

/**
 * One quote from the token view. An unknown link has no sheet, and a sheet
 * carries exactly the lines the view holds, in their saved order.
 */
export function quoteSheet(view: QuoteSheetSource): QuoteSheet | null {
  if (view.state === "unknown") return null;
  if (!view.businessName || !view.number || !view.title) return null;

  const zone = view.timeZone ?? "UTC";
  const stateWords = QUOTE_SHEET[view.answer];
  const hasDay =
    (view.answer === "accepted" || view.answer === "declined") && Boolean(view.decidedAt);
  const stateLine =
    view.answer === "expired" && view.validUntil
      ? `${stateWords} on ${dateWords(view.validUntil)}`
      : hasDay && view.decidedAt
        ? `${stateWords} on ${dayWords(view.decidedAt, zone)}`
        : stateWords;

  return {
    businessName: view.businessName,
    logoUrl: view.logoUrl ?? null,
    number: view.number,
    title: view.title,
    personName: view.personName,
    quoteDateWords: view.createdAt ? dayWords(view.createdAt, zone) : "No date",
    validUntilDate: view.validUntil ? dateWords(view.validUntil) : "No end date",
    stateWords,
    stateLine,
    lines: view.lines.map((line) => ({
      id: line.id,
      description: line.description,
      quantityWords: quantityWords(line.quantity),
      unitPriceWords: quotePriceWords(line.unitPriceCents, view.currency),
      amountWords: quotePriceWords(line.lineTotalCents, view.currency),
    })),
    totalWords: quoteTotalWords(view.totalCents, view.currency),
    note: view.note,
    signature: view.signature
      ? {
          name: view.signature.signerName,
          dateWords: dayWords(view.signature.acceptedAt, zone),
          image: view.signature.signatureImage,
        }
      : null,
  };
}
