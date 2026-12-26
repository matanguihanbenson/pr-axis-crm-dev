import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { listExportFilename } from "@/lib/list-export-name";
import { QUOTE_ORDERS, QUOTE_ORDER_LABEL, quoteListHref, quoteOrder } from "@/lib/quote-list";

describe("the quotes order row", () => {
  test("offers three orders and keeps the search, status and order", () => {
    expect([...QUOTE_ORDERS]).toEqual(["newest", "biggest", "waiting"]);
    expect(QUOTE_ORDER_LABEL.waiting).toBe("Waiting longest");
    expect(quoteOrder("biggest")).toBe("biggest");
    expect(quoteOrder("junk")).toBe("newest");
    expect(quoteListHref({ query: "acme", status: "sent", order: "biggest" })).toBe(
      "/quotes?status=sent&order=biggest&q=acme",
    );
    expect(quoteListHref({ query: "acme", order: "newest" })).toBe("/quotes?q=acme");
    expect(quoteListHref({ status: "draft", order: "waiting", page: 2 })).toBe(
      "/quotes?status=draft&order=waiting&page=2",
    );
  });

  test("the export names the two orders that can collide with another file", () => {
    expect(listExportFilename("quotes", "order-biggest", "2026-12-26")).toBe("quotes-biggest-first.csv");
    expect(listExportFilename("quotes", "order-waiting", "2026-12-26")).toBe("quotes-waiting-longest.csv");
  });

  test("the page sorts the one read and sends the order to the export", () => {
    const page = readFileSync("app/(client)/quotes/page.tsx", "utf8");
    expect(page).toContain('right.totalCents - left.totalCents');
    expect(page).toContain("left.createdAt.localeCompare(right.createdAt)");
    expect(page).toContain('label="Quote order"');
    expect(page).toContain("order: order === \"newest\" ? undefined : `order-${order}`");
    const source = readFileSync("lib/db/list-export.ts", "utf8");
    expect(source).toContain("exportOrder === \"order-biggest\"");
    expect(source).toContain('listExportFilename(\n        "quotes"');
  });
});
