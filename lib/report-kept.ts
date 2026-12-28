import { invoiceMoneyWords } from "@/lib/invoice-words";

export const REPORT_KEPT = {
  title: "What you kept",
  description:
    "Money in from the payments you recorded, minus money out from the expenses you recorded, in your business currency.",
  moneyIn: "Money in",
  moneyOut: "Money out",
  kept: "Kept",
  note: "Money in from clients, minus what you spent.",
  empty: "No money came in or out in this range.",
  noCurrency: "Set a business currency to see what you kept.",
} as const;

export function keptCents(inCents: number, outCents: number): number {
  return inCents - outCents;
}

/** "You spent $300 more than you took in." when expenses beat payments. */
export function overspentWords(
  inCents: number,
  outCents: number,
  currency: string | null,
): string | null {
  if (outCents <= inCents) return null;
  return `You spent ${invoiceMoneyWords(outCents - inCents, currency)} more than you took in.`;
}

/** "$400 more than last month" for the kept amount against the month before. */
export function keptCompareWords(
  kept: number,
  lastKept: number | null,
  currency: string | null,
): string | null {
  if (lastKept === null) return null;
  const diff = kept - lastKept;
  if (diff === 0) return "The same as last month";
  if (diff > 0) return `${invoiceMoneyWords(diff, currency)} more than last month`;
  return `${invoiceMoneyWords(-diff, currency)} less than last month`;
}
