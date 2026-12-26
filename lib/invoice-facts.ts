import { invoiceMoneyWords } from "@/lib/invoice-words";

/** The short facts above the Invoices list, each one a press to its list. */
export type InvoiceFactKey = "waiting" | "late" | "due7" | "paid" | "drafts";

export type InvoiceFact = { key: InvoiceFactKey; words: string; href: string };

export function invoiceFactsHref({
  q,
  filter,
}: {
  q?: string | null;
  filter: string;
}): string {
  const search = new URLSearchParams();
  if (q?.trim()) search.set("q", q.trim());
  search.set("filter", filter);
  return `/invoices?${search.toString()}`;
}

/** "3 late, $1,200 owed" */
export function invoiceLateFactWords(count: number, cents: number, currency: string | null): string {
  return `${count} late, ${invoiceMoneyWords(cents, currency)} owed`;
}

/** "Nothing is due in the next 7 days." */
export const INVOICE_DUE_SOON_NONE = "Nothing is due in the next 7 days.";

/** "Invoices in EUR are not counted." */
export function invoiceFactsOtherCurrencyWords(codes: readonly string[]): string | null {
  if (codes.length === 0) return null;
  if (codes.length === 1) return `Invoices in ${codes[0]} are not counted.`;
  return `Invoices in ${codes.slice(0, -1).join(", ")} and ${codes.at(-1)} are not counted.`;
}

export function invoiceFacts(input: {
  waitingCount: number;
  waitingCents: number;
  lateCount: number;
  lateCents: number;
  dueSoonCents: number;
  paidCents: number;
  draftCount: number;
  currency: string | null;
  q?: string | null;
}): InvoiceFact[] {
  const facts: InvoiceFact[] = [];
  if (input.waitingCount > 0) {
    facts.push({
      key: "waiting",
      words: `${input.waitingCount} waiting, ${invoiceMoneyWords(input.waitingCents, input.currency)}`,
      href: invoiceFactsHref({ q: input.q, filter: "waiting" }),
    });
  }
  if (input.lateCount > 0) {
    facts.push({
      key: "late",
      words: invoiceLateFactWords(input.lateCount, input.lateCents, input.currency),
      href: invoiceFactsHref({ q: input.q, filter: "overdue" }),
    });
  }
  if (input.dueSoonCents > 0) {
    facts.push({
      key: "due7",
      words: `${invoiceMoneyWords(input.dueSoonCents, input.currency)} due in the next 7 days`,
      href: invoiceFactsHref({ q: input.q, filter: "waiting" }),
    });
  }
  if (input.paidCents > 0) {
    facts.push({
      key: "paid",
      words: `${invoiceMoneyWords(input.paidCents, input.currency)} paid this month`,
      href: invoiceFactsHref({ q: input.q, filter: "paid-month" }),
    });
  }
  if (input.draftCount > 0) {
    facts.push({
      key: "drafts",
      words: input.draftCount === 1 ? "1 draft waiting" : `${input.draftCount} drafts waiting`,
      href: invoiceFactsHref({ q: input.q, filter: "drafts" }),
    });
  }
  return facts;
}
