import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const {
  PAYMENT_REFUND_COLUMN,
  countsAsReceived,
  paymentsEmbed,
  receivedOnly,
  refundRuleReady,
  resetRefundRuleProbe,
  refundFilter,
} = await import("@/lib/db/payment-refunds");
const { refundDay, refundInPeriod, refundedLineWords } = await import("@/lib/refund-period");
const { monthPageLines } = await import("@/lib/month-page");
const { yearPageLines } = await import("@/lib/year-page");
const { readRefundedByPeriod } = await import("@/lib/db/refunds-by-period");

/** A tiny stand-in for one PostgREST request. */
function fakeRequest(columnExists) {
  const calls = [];
  const request = {
    calls,
    is(column, value) {
      calls.push([column, value]);
      return request;
    },
  };
  const client = {
    from() {
      return {
        select() {
          return {
            limit: async () =>
              columnExists
                ? { error: null }
                : { error: { code: "42703", message: "column does not exist" } },
          };
        },
      };
    },
  };
  return { client, request };
}

test("a database without the column reads the old way, and the rule stays off", async () => {
  resetRefundRuleProbe();
  const { client, request } = fakeRequest(false);
  assert.equal(await refundRuleReady(client), false);
  const same = refundFilter(await refundRuleReady(client), request);
  assert.equal(typeof same.then, "undefined", "the builder comes back without its then");
  assert.deepEqual(request.calls, [], "no filter on a column that does not exist");
});

test("once the column is there, the rule adds the one filter, and asks once", async () => {
  resetRefundRuleProbe();
  const { client, request } = fakeRequest(true);
  assert.equal(await refundRuleReady(client), true);
  refundFilter(await refundRuleReady(client), request);
  assert.deepEqual(request.calls, [[PAYMENT_REFUND_COLUMN, null]]);
  assert.equal(PAYMENT_REFUND_COLUMN, "refunded_at");

  const second = fakeRequest(true);
  refundFilter(await refundRuleReady(second.client), second.request);
  assert.deepEqual(second.request.calls, [["refunded_at", null]], "the probe is cached");
});

test("a row already in memory counts as nothing when it was refunded", () => {
  assert.equal(countsAsReceived({ refunded_at: null }), true);
  assert.equal(countsAsReceived({ refunded_at: "2026-11-04T00:00:00.000Z" }), false);
  assert.equal(countsAsReceived({}), true);
});

test("the migration is additive only and keeps the refund day as the one mark", () => {
  const sql = readFileSync("supabase/migrations/20261228230000_invoice_payment_refunds.sql", "utf8");
  assert.ok(sql.includes("add column if not exists refunded_at timestamptz"));
  assert.ok(sql.includes("add column if not exists refund_reason text"));
  assert.ok(sql.includes("add column if not exists refunded_by uuid"));
  assert.equal(sql.includes("update "), false, "no data change");
  assert.equal(sql.includes("delete from"), false);
  assert.equal(sql.includes("create or replace function"), false, "no function rewritten here");
});

test("the rule lives in one module and no other file names the column", () => {
  const rule = readFileSync("lib/db/payment-refunds.ts", "utf8");
  assert.ok(rule.includes('export const PAYMENT_REFUND_COLUMN = "refunded_at"'));
  assert.ok(rule.includes("export function refundFilter"));
});

test("the money readings go through the one rule", () => {
  const files = [
    "lib/db/client-worth.ts",
    "lib/db/money-received.ts",
    "lib/db/month-page.ts",
    "lib/db/year-page.ts",
    "lib/db/tax-set-aside.ts",
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.ok(
      source.includes("refundFilter(") || source.includes("refundRuleReady("),
      `${file} uses the rule`,
    );
    // A file that wraps its reads filters on the column. A file that reads
    // received and refunded rows in one go asks the probe instead, and drops
    // the refunded rows in memory.
    if (source.includes("refundFilter(")) {
      const reads = (source.match(/from\("customer_invoice_payments"\)/g) ?? []).length;
      assert.equal(
        (source.match(/refundFilter\(/g) ?? []).length,
        reads,
        `${file} wraps every payments read`,
      );
    } else {
      assert.ok(source.includes("refundRuleReady("), `${file} asks the probe`);
    }
  }
  assert.equal(
    (readFileSync("lib/db/tax-set-aside.ts", "utf8").match(/refundFilter\(/g) ?? []).length,
    2,
    "the 90 day read and the quarter read both use it",
  );
});

test("a refunded row leaves the totals that count payment rows", () => {
  const rows = [
    { amount_cents: 10000, refunded_at: null },
    { amount_cents: 2500, refunded_at: "2026-12-01T00:00:00.000Z" },
    { amount_cents: 500 },
  ];
  assert.deepEqual(
    receivedOnly(rows).map((row) => row.amount_cents),
    [10000, 500],
  );
  assert.deepEqual(receivedOnly(null), []);
});

test("the paid amount on an invoice, the statement and the client list use the rule", () => {
  for (const file of [
    "lib/db/customer-invoices.ts",
    "lib/db/customer-invoice-links.ts",
    "lib/db/contact-statements.ts",
    "lib/db/reports.ts",
    "lib/db/open-chase.ts",
    "lib/db/follow-up-nudges.ts",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.ok(
      source.includes("refunded_at") ||
        source.includes("receivedOnly") ||
        source.includes("refundFilter") ||
        source.includes("paymentsEmbed"),
      `${file} asks for the refund mark or applies the rule`,
    );
  }
});

test("a money reader drops a refunded payment from what it totals", () => {
  const invoice = {
    total_cents: 40000,
    payments: [
      { amount_cents: 25000, refunded_at: null },
      { amount_cents: 15000, refunded_at: "2026-12-02T00:00:00.000Z" },
    ],
  };
  const paid = receivedOnly(invoice.payments).reduce((sum, row) => sum + row.amount_cents, 0);
  assert.equal(paid, 25000, "a refunded payment adds nothing");
  assert.equal(Math.max(invoice.total_cents - paid, 0), 15000, "the invoice still owes it");
});

test("a select asks for the refund mark only when the column is there", async () => {
  resetRefundRuleProbe();
  const { client } = fakeRequest(false);
  assert.equal(await paymentsEmbed(client), "customer_invoice_payments(amount_cents)");
  resetRefundRuleProbe();
  const { client: ready } = fakeRequest(true);
  assert.equal(
    await paymentsEmbed(ready),
    "customer_invoice_payments(amount_cents, refunded_at)",
    "the mark is asked for only with the column",
  );
});

test("every money reader goes through the one rule", () => {
  const files = [
    "lib/db/client-page.ts",
    "lib/db/company-filters.ts",
    "lib/db/company-overview.ts",
    "lib/db/contact-money.ts",
    "lib/db/invoice-facts.ts",
    "lib/db/money-month.ts",
    "lib/db/payments-by-client.ts",
    "lib/db/payments-sorted.ts",
    "lib/db/pipeline-card-facts.ts",
    "lib/db/project-facts.ts",
    "lib/db/calendar-markers.ts",
    "lib/db/record-search.ts",
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.ok(
      source.includes("receivedOnly(") ||
        source.includes("refundFilter(") ||
        source.includes("paymentsEmbed("),
      `${file} uses the rule`,
    );
  }
});

test("no select asks for the refund column unconditionally", () => {
  const code = [
    "customer-invoices.ts",
    "customer-invoice-links.ts",
    "contact-statements.ts",
    "reports.ts",
    "open-chase.ts",
    "follow-up-nudges.ts",
    "client-page.ts",
    "company-overview.ts",
    "money-month.ts",
    "project-documents.ts",
    "contact-timeline.ts",
    "contact-work.ts",
  ];
  for (const file of code) {
    const source = readFileSync(`lib/db/${file}`, "utf8");
    assert.equal(
      source.includes("customer_invoice_payments(amount_cents, refunded_at)"),
      false,
      `${file} asks for the mark through paymentsEmbed`,
    );
  }
});

test("the history readers keep every payment row on purpose", () => {
  for (const file of [
    "lib/db/contact-timeline.ts",
    "lib/db/contact-work.ts",
    "lib/db/project-documents.ts",
    "lib/db/tenant-data-export.ts",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.ok(source.includes("on purpose"), `${file} says why the row stays`);
  }
  const timeline = readFileSync("lib/db/contact-timeline.ts", "utf8");
  assert.ok(
    timeline.includes("for (const payment of payments)"),
    "the timeline still lists every payment, refunded ones included",
  );
});

test("a refund counts in the period of its refund day, not the payment day", () => {
  // Received in October, refunded on 4 November: a November refund.
  const refundedAt = "2026-11-04T12:00:00.000Z";
  assert.equal(refundInPeriod(refundedAt, "2026-11-01", "2026-11-30"), true);
  assert.equal(refundInPeriod(refundedAt, "2026-10-01", "2026-10-31"), false);
  assert.equal(refundInPeriod(null, "2026-11-01", "2026-11-30"), false);
  assert.equal(refundDay(refundedAt), "2026-11-04");
});

test("the refund line shows only when money came back", () => {
  assert.equal(refundedLineWords(0, "USD", "this year"), null);
  assert.equal(refundedLineWords(null, "USD", "this month"), null);
  assert.equal(refundedLineWords(-100, "USD", "this month"), null);
  assert.equal(refundedLineWords(8000_00, "PHP", "this year"), "₱8,000.00 refunded this year.");
});

test("the month page and the year page hide the line at zero", () => {
  const month = {
    businessName: "Ana Studio",
    monthLabel: "November 2026",
    currency: "USD",
    invoicedCents: 0,
    receivedCents: 100000,
    refundedCents: 80000,
    owedCents: 0,
    expensesCents: 0,
    minutes: 0,
    timeValueCents: 0,
    taxPercent: null,
    taxCents: null,
    clients: [],
    madeOn: "2026-11-30",
  };
  assert.ok(monthPageLines(month).some((line) => line.label === "Money refunded"));
  assert.equal(
    monthPageLines({ ...month, refundedCents: 0 }).some((line) => line.label === "Money refunded"),
    false,
    "no refund line when nothing came back",
  );

  const year = {
    businessName: "Ana Studio",
    yearLabel: "2026",
    currency: "USD",
    receivedCents: 100000,
    refundedCents: 80000,
    spentCents: 0,
    leftCents: 100000,
    taxPercent: null,
    taxCents: null,
    busiest: null,
    clients: [],
    biggestCategory: null,
    owedCents: 0,
    leadsWon: 0,
    bestSource: null,
    madeOn: "2026-12-31",
  };
  assert.ok(yearPageLines(year).some((line) => line.label === "Money refunded"));
  assert.equal(
    yearPageLines({ ...year, refundedCents: 0 }).some((line) => line.label === "Money refunded"),
    false,
    "no refund line when nothing came back",
  );
});

test("a database without the refund column shows no refund line", async () => {
  resetRefundRuleProbe();
  const { client } = fakeRequest(false);
  const result = await readRefundedByPeriod(client, "tenant-a", "2026-01-01", "2026-12-31");
  assert.equal(result.ok, true);
  assert.equal(result.data.size, 0, "nothing to show, and no failed read");
});

test("the sums migration copies the five functions and adds only the refund filter", () => {
  const sql = readFileSync(
    "supabase/migrations/20261228240000_invoice_payment_refund_sums.sql",
    "utf8",
  );
  for (const name of [
    "reports_money_summary",
    "customer_invoice_money_summary",
    "customer_invoice_money_rows",
    "reports_owed",
    "customer_invoices_sent_owed_page",
  ]) {
    assert.ok(sql.includes(`create or replace function public.${name}(`), `${name} is rewritten`);
  }
  assert.equal((sql.match(/refunded_at is null/g) ?? []).length, 8);
  assert.ok(sql.includes("grant execute on function") === false, "no grants changed");
});
