import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  TAX_QUARTERS,
  TAX_SET_ASIDE_COPY,
  taxQuarterBounds,
  taxQuarterOf,
  taxSetAsideCents,
} = await import("@/lib/tax-set-aside");
const { TaxSetAsideCard } = await import("@/components/client/reports/TaxSetAsideCard");

test("a day lands in the right quarter, at the edges", () => {
  assert.equal(taxQuarterOf("2026-01-01"), 1);
  assert.equal(taxQuarterOf("2026-03-31"), 1, "31 March is still Q1");
  assert.equal(taxQuarterOf("2026-04-01"), 2, "1 April starts Q2");
  assert.equal(taxQuarterOf("2026-06-30"), 2);
  assert.equal(taxQuarterOf("2026-07-01"), 3);
  assert.equal(taxQuarterOf("2026-09-30"), 3);
  assert.equal(taxQuarterOf("2026-10-01"), 4);
  assert.equal(taxQuarterOf("2026-12-31"), 4, "31 December is still Q4");
  assert.equal(taxQuarterOf("nonsense"), 1);

  assert.deepEqual(taxQuarterBounds(2026, 1), { from: "2026-01-01", to: "2026-03-31" });
  assert.deepEqual(taxQuarterBounds(2026, 2), { from: "2026-04-01", to: "2026-06-30" });
  assert.deepEqual(taxQuarterBounds(2026, 4), { from: "2026-10-01", to: "2026-12-31" });
  assert.deepEqual(taxQuarterBounds(2024, 1), { from: "2024-01-01", to: "2024-03-31" }, "a leap year ends March the same way");
  assert.deepEqual(
    TAX_QUARTERS.map((quarter) => quarter.label),
    ["Q1 January to March", "Q2 April to June", "Q3 July to September", "Q4 October to December"],
  );
});

test("the share is the one helper the card already used", () => {
  assert.equal(taxSetAsideCents(210000, 12), 25200);
  assert.equal(taxSetAsideCents(0, 12), 0);
  assert.equal(TAX_SET_ASIDE_COPY.thisQuarter, "This quarter");
  assert.equal(TAX_SET_ASIDE_COPY.noQuarterMoney, "No money received");
  assert.equal(
    TAX_SET_ASIDE_COPY.quarterHeadline("$2,100.00", "$252.00", 12),
    "$2,100.00 received this quarter. $252.00 to put aside at 12%.",
  );
});

function card(overrides = {}) {
  return createElement(TaxSetAsideCard, {
    percent: 12,
    receivedCents: 210000,
    currency: "USD",
    quarters: [
      { key: "q1", label: "Q1 January to March", receivedCents: 210000, isCurrent: false },
      { key: "q2", label: "Q2 April to June", receivedCents: 0, isCurrent: false },
      { key: "q3", label: "Q3 July to September", receivedCents: 50000, isCurrent: false },
      { key: "q4", label: "Q4 October to December", receivedCents: 30000, isCurrent: true },
    ],
    otherCurrencies: [],
    ...overrides,
  });
}

test("the card shows four quarters, marks this one and keeps a quiet empty quarter", () => {
  const html = renderToStaticMarkup(card());
  for (const label of ["Q1 January to March", "Q2 April to June", "Q3 July to September", "Q4 October to December"]) {
    assert.ok(html.includes(label), label);
  }
  assert.ok(html.includes(TAX_SET_ASIDE_COPY.thisQuarter));
  assert.ok(html.includes(TAX_SET_ASIDE_COPY.noQuarterMoney));
  assert.equal(html.split(TAX_SET_ASIDE_COPY.thisQuarter).length - 1, 1, "one quarter is marked");
  assert.ok(html.includes("$300.00 received this quarter. $36.00 to put aside at 12%."));
  assert.ok(html.includes("$2,100.00"));
  assert.ok(html.includes("$252.00 to put aside at 12%"));
});

test("a current quarter with nothing reads plainly, not a zero loss", () => {
  const html = renderToStaticMarkup(
    card({
      quarters: [
        { key: "q1", label: "Q1 January to March", receivedCents: 0, isCurrent: true },
        { key: "q2", label: "Q2 April to June", receivedCents: 0, isCurrent: false },
        { key: "q3", label: "Q3 July to September", receivedCents: 0, isCurrent: false },
        { key: "q4", label: "Q4 October to December", receivedCents: 0, isCurrent: false },
      ],
    }),
  );
  assert.ok(html.includes("No money received this quarter."));
  assert.equal(html.includes("$0.00 received this quarter"), false);
});

test("another currency is named, never added in", () => {
  const html = renderToStaticMarkup(card({ otherCurrencies: ["EUR"] }));
  assert.ok(html.includes("Payments in EUR are not counted."));
});

test("the money gate and one bounded quarter read", () => {
  const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
  assert.ok(page.includes("readReceivedByQuarter("));
  assert.ok(page.includes("taxPercent !== null"));
  assert.ok(page.includes("view === \"clients\" && taxPercent !== null"));
  assert.ok(page.includes("quarters={taxQuarterResult?.ok ? taxQuarterRows : []}"));
  assert.equal((page.match(/readReceivedByQuarter\(/g) ?? []).length, 1, "one read for the quarters");

  const reader = readFileSync("lib/db/tax-set-aside.ts", "utf8");
  assert.equal((reader.match(/from\("customer_invoice_payments"\)/g) ?? []).length, 2, "the old 90 day read and one quarter read");
  assert.ok(reader.includes("taxQuarterBounds("));
});
