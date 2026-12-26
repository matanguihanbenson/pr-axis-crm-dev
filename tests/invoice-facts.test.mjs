import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  INVOICE_DUE_SOON_NONE,
  invoiceFacts,
  invoiceFactsHref,
  invoiceFactsOtherCurrencyWords,
  invoiceLateFactWords,
} from "@/lib/invoice-facts";

describe("the invoice facts strip", () => {
  test("writes the four facts in plain words", () => {
    expect(invoiceLateFactWords(3, 120000, "USD")).toBe("3 late, $1,200 owed");
    const facts = invoiceFacts({
      lateCount: 3,
      lateCents: 120000,
      dueSoonCents: 80000,
      paidCents: 450000,
      draftCount: 2,
      currency: "USD",
      q: "acme",
    });
    expect(facts.map((fact) => fact.words)).toEqual([
      "3 late, $1,200 owed",
      "$800 due in the next 7 days",
      "$4,500 paid this month",
      "2 drafts waiting",
    ]);
    expect(facts[0].href).toBe("/invoices?q=acme&filter=overdue");
    expect(facts[3].words).toBe("2 drafts waiting");
    expect(INVOICE_DUE_SOON_NONE).toContain("next 7 days");
  });

  test("leaves a zero fact out and keeps the search word", () => {
    const facts = invoiceFacts({
      lateCount: 0,
      lateCents: 0,
      dueSoonCents: 0,
      paidCents: 0,
      draftCount: 1,
      currency: "USD",
    });
    expect(facts).toHaveLength(1);
    expect(facts[0].words).toBe("1 draft waiting");
    expect(invoiceFactsHref({ filter: "overdue" })).toBe("/invoices?filter=overdue");
    expect(invoiceFactsHref({ q: " roof ", filter: "drafts" })).toBe("/invoices?q=roof&filter=drafts");
  });

  test("names another currency in one plain line", () => {
    expect(invoiceFactsOtherCurrencyWords([])).toBeNull();
    expect(invoiceFactsOtherCurrencyWords(["EUR"])).toBe("Invoices in EUR are not counted.");
  });

  test("the page reads the due soon facts once and renders the strip", () => {
    const page = readFileSync("app/(client)/invoices/page.tsx", "utf8");
    expect(page).toContain("readInvoiceDueSoon(");
    expect(page.match(/readInvoiceDueSoon\(/g)?.length).toBe(1);
    expect(page).toContain("<InvoiceFactsStrip");
    expect(page).toContain("invoiceFactsOtherCurrencyWords(factsOtherCurrencies)");
    expect(page).not.toContain("InvoicesListSummary");
    expect(page).toContain("stripFilter");
    expect(page).toContain("lateFilter");

    const reader = readFileSync("lib/db/invoice-facts.ts", "utf8");
    expect(reader).toContain('from("customer_invoices")');
    expect(reader).toContain('.eq("state", "sent")');
    expect(reader).toContain(".gte(\"due_date\", today)");
    expect(reader).toContain(".lte(\"due_date\", through)");
    expect(reader).toContain('.eq("tenant_id", tenantId)');
  });
});
