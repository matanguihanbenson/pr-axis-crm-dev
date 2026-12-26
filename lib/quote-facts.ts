import { quoteWinWords } from "@/lib/report-quotes";
import { quoteTotalWords } from "@/lib/quotes-words";

export type QuoteFact = { key: string; words: string; href: string };

export function quoteFactsHref({ q, filter }: { q?: string | null; filter: string }): string {
  const search = new URLSearchParams();
  if (q?.trim()) search.set("q", q.trim());
  search.set("filter", filter);
  return `/quotes?${search.toString()}`;
}

/** "Invoices in EUR are not counted." */
export function quoteFactsOtherCurrencyWords(codes: readonly string[]): string | null {
  if (codes.length === 0) return null;
  if (codes.length === 1) return `Quotes in ${codes[0]} are not counted.`;
  return `Quotes in ${codes.slice(0, -1).join(", ")} and ${codes.at(-1)} are not counted.`;
}

/** Up to four quote facts, in the list's own words. A zero fact is left out. */
export function quoteFacts(input: {
  waitingCount: number;
  waitingCents: number;
  acceptedMonthCount: number;
  sentMonthCount: number;
  acceptedMonthCents: number;
  draftCount: number;
  currency: string | null;
  q?: string | null;
}): QuoteFact[] {
  const facts: QuoteFact[] = [];
  if (input.waitingCount > 0) {
    facts.push({
      key: "waiting",
      words: `${input.waitingCount} waiting, ${quoteTotalWords(input.waitingCents, input.currency)}`,
      href: quoteFactsHref({ q: input.q, filter: "waiting" }),
    });
  }
  if (input.sentMonthCount > 0) {
    facts.push({
      key: "win",
      words: quoteWinWords(input.acceptedMonthCount, input.sentMonthCount),
      href: quoteFactsHref({ q: input.q, filter: "accepted-month" }),
    });
  }
  if (input.acceptedMonthCents > 0) {
    facts.push({
      key: "accepted",
      words: `${quoteTotalWords(input.acceptedMonthCents, input.currency)} accepted this month`,
      href: quoteFactsHref({ q: input.q, filter: "accepted-month" }),
    });
  }
  if (input.draftCount > 0) {
    facts.push({
      key: "drafts",
      words: input.draftCount === 1 ? "1 draft waiting" : `${input.draftCount} drafts waiting`,
      href: quoteFactsHref({ q: input.q, filter: "drafts" }),
    });
  }
  return facts;
}
