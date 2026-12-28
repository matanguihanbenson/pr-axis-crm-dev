import { mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));

const { resetRefundRuleProbe } = await import("@/lib/db/payment-refunds");
const { listRefundRows } = await import("@/lib/db/refund-list");
const {
  parseRefundRange,
  refundEmptyWords,
  refundHref,
  refundRangeBounds,
  refundTotalLines,
  refundTotalWords,
} = await import("@/lib/refund-list");

/** A stand-in for one PostgREST request that answers with the given rows. */
function fakeClient({ columnExists = true, rows = [] } = {}) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    not: () => chain,
    gte: () => chain,
    lte: () => chain,
    order: () => chain,
    limit: () => chain,
    returns: async () => ({ data: rows, error: null }),
    then: (resolve) => resolve({ error: columnExists ? null : { code: "42703" } }),
  };
  return { from: () => chain };
}

const refundRow = {
  id: "pay-1",
  amount_cents: 800000,
  refunded_at: "2026-11-12T12:00:00.000Z",
  refund_reason: "Damaged print run",
  refunded_by: null,
  invoice: {
    id: "inv-1",
    number: "INV-0007",
    currency: "php",
    contact: { name: "Ana Cruz" },
    company: null,
  },
};

test("the total matches the Reports line, one block per currency", () => {
  assert.equal(refundTotalWords(3200000, "PHP", "year"), "₱32,000.00 refunded in this year.");
  assert.equal(refundTotalWords(500000, "USD", "month"), "$5,000.00 refunded in this month.");
  const lines = refundTotalLines(
    new Map([
      ["USD", 100000],
      ["PHP", 3200000],
    ]),
    "year",
  );
  assert.equal(lines.length, 2, "two currencies stay two blocks");
  assert.equal(lines[0], "₱32,000.00 refunded in this year.");
  assert.equal(lines[1], "$1,000.00 refunded in this year.");
});

test("the range defaults to this year and keeps only three choices", () => {
  assert.equal(parseRefundRange(undefined), "year");
  assert.equal(parseRefundRange("last-week"), "year");
  assert.equal(parseRefundRange("month"), "month");
  assert.equal(parseRefundRange("all"), "all");
  assert.equal(refundHref("year"), "/refunds");
  assert.equal(refundHref("all"), "/refunds?range=all");
  assert.deepEqual(refundRangeBounds("year", "2026-12-28"), {
    from: "2026-01-01",
    to: "2026-12-31",
  });
});

test("the empty state says it in plain words", () => {
  assert.equal(refundEmptyWords("year"), "No money refunded in this year.");
  assert.equal(refundEmptyWords("month"), "No money refunded in this month.");
});

test("a refund row carries its day, client, invoice, amount and reason", async () => {
  resetRefundRuleProbe();
  const result = await listRefundRows(fakeClient({ rows: [refundRow] }), "tenant-a", {
    from: "2026-01-01",
    to: "2026-12-31",
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.off, false);
  assert.equal(result.data.rows.length, 1);
  assert.equal(result.data.total, 1, "the total counts every refund, not only the page");
  assert.deepEqual(result.data.rows[0], {
    id: "pay-1",
    invoiceId: "inv-1",
    invoiceNumber: "INV-0007",
    clientName: "Ana Cruz",
    amountCents: 800000,
    currency: "PHP",
    refundedOn: "2026-11-12",
    reason: "Damaged print run",
    refundedByName: null,
  });
});

test("a database without the refund column answers off, with no rows", async () => {
  resetRefundRuleProbe();
  const result = await listRefundRows(fakeClient({ columnExists: false }), "tenant-a", {
    from: "2026-01-01",
    to: "2026-12-31",
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.off, true);
  assert.equal(result.data.rows.length, 0);
  assert.equal(result.data.total, 0);
});
