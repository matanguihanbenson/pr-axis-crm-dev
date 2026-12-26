import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { quoteFacts, quoteFactsHref, quoteFactsOtherCurrencyWords } from "@/lib/quote-facts";
import { invoiceFacts } from "@/lib/invoice-facts";

describe("the quote facts strip", () => {
  test("writes the four facts in plain words", () => {
    const facts = quoteFacts({
      waitingCount: 3,
      waitingCents: 240000,
      acceptedMonthCount: 4,
      sentMonthCount: 10,
      acceptedMonthCents: 180000,
      draftCount: 2,
      currency: "USD",
      q: "acme",
    });
    expect(facts.map((fact) => fact.words)).toEqual([
      "3 waiting, $2,400.00",
      "4 of 10 accepted, 40%",
      "$1,800.00 accepted this month",
      "2 drafts waiting",
    ]);
    expect(facts[0].href).toBe("/quotes?q=acme&filter=waiting");
  });

  test("leaves a zero fact out and keeps the search word", () => {
    const facts = quoteFacts({
      waitingCount: 0,
      waitingCents: 0,
      acceptedMonthCount: 0,
      sentMonthCount: 0,
      acceptedMonthCents: 0,
      draftCount: 1,
      currency: "USD",
    });
    expect(facts).toHaveLength(1);
    expect(facts[0].words).toBe("1 draft waiting");
    expect(quoteFactsHref({ filter: "drafts" })).toBe("/quotes?filter=drafts");
  });

  test("names another currency in one plain line", () => {
    expect(quoteFactsOtherCurrencyWords([])).toBeNull();
    expect(quoteFactsOtherCurrencyWords(["EUR"])).toBe("Quotes in EUR are not counted.");
  });

  test("the invoices page shows one strip and keeps the waiting fact", () => {
    const facts = invoiceFacts({
      waitingCount: 5,
      waitingCents: 200000,
      lateCount: 3,
      lateCents: 120000,
      dueSoonCents: 80000,
      paidCents: 450000,
      draftCount: 2,
      currency: "USD",
    });
    expect(facts[0].words).toBe("5 waiting, $2,000");
    const page = readFileSync("app/(client)/invoices/page.tsx", "utf8");
    expect(page).not.toContain("InvoicesListSummary");
    expect(page).toContain("<InvoiceFactsStrip");
    expect(page.match(/invoiceFacts\(/g)?.length).toBe(1);

    const quotes = readFileSync("app/(client)/quotes/page.tsx", "utf8");
    expect(quotes).not.toContain("QuoteListSummary");
    expect(quotes).toContain("<InvoiceFactsStrip");
    expect(quotes).toContain("readQuoteFacts(supabase, tenant.id");

    const reader = readFileSync("lib/db/quote-facts.ts", "utf8");
    expect(reader).toContain('from("quotes")');
    expect(reader).toContain("quoteClosed");
    expect(reader).toContain(".limit(500)");
  });
});
