/**
 * Words for the company page money block, the last-contact line and the
 * recent document list. Kept in one place so the page reads as one voice.
 */

export const COMPANY_MONEY = {
  title: "Money with this company",
  description: "Still owed on sent invoices, the oldest late day and payments recorded this year.",
  stillOwed: "Still owed",
  oldestLate: "Oldest late",
  paidThisYear: "Paid this year",
  openQuotes: "Open quotes",
  nothingOwed: "Nothing is owed to you by this company.",
  nothingLate: "Nothing is late.",
  noPayment: "No payment is recorded for this company this year.",
  noOpenQuotes: "No open quotes for this company.",
  noMoney: "No money is recorded with this company yet.",
  noContact: "No contact yet",
  documentsTitle: "Recent invoices and quotes",
  documentsDescription: "The five newest invoices and quotes for this company.",
  documentsEmpty: "No invoices or quotes for this company yet.",
  documentsTitleColumn: "Document",
  documentsDateColumn: "Date",
  documentsAmountColumn: "Amount",
  documentsStateColumn: "State",
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Last spoke today", "Last spoke 3 days ago", or "No contact yet". */
export function lastSpokeWords(at: string | null, now: Date): string {
  if (!at) return COMPANY_MONEY.noContact;
  const time = new Date(at).getTime();
  if (Number.isNaN(time)) return COMPANY_MONEY.noContact;
  const days = Math.max(0, Math.floor((now.getTime() - time) / DAY_MS));
  if (days === 0) return "Last spoke today";
  if (days === 1) return "Last spoke yesterday";
  return `Last spoke ${days} days ago`;
}

/** "12 days late", "1 day late", or "Nothing is late." */
export function oldestLateWords(days: number | null): string {
  if (days === null || days <= 0) return COMPANY_MONEY.nothingLate;
  return days === 1 ? "1 day late" : `${days} days late`;
}
