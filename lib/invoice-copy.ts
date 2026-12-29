/** The copy press on an invoice page. No amount appears in the press or the toast. */
export const INVOICE_COPY = {
  press: "Make a copy",
  toast: "The copy is ready as a new draft.",
  failed: "It did not save.",
} as const;

function dayNumber(day: string): number {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
}

/**
 * The copy is issued today and keeps the same gap between issue day and due
 * day as the original, so a 14 day invoice stays a 14 day invoice.
 */
export function invoiceCopyDates(
  today: string,
  issueDate: string,
  dueDate: string,
): { issueDate: string; dueDate: string } {
  const gap = Math.max(0, dayNumber(dueDate) - dayNumber(issueDate));
  const due = new Date(Date.parse(`${today}T00:00:00Z`) + gap * 86_400_000);
  return { issueDate: today, dueDate: due.toISOString().slice(0, 10) };
}
