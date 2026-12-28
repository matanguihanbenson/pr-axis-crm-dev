import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  buildReportMoney,
  leftOverLine,
  moneyCountLine,
  reportMoneyExpensesHref,
  reportMoneyPaymentsHref,
  reportMoneyTitle,
  REPORT_MONEY,
} = await import("@/lib/report-money");
const { MoneySummaryCard } = await import("@/components/client/reports/MoneySummaryCard");
const { reportRange } = await import("@/lib/db/reports");

test("each currency keeps its own money in, money out and left over", () => {
  const rows = buildReportMoney(
    [
      { currency: "usd", in_cents: 50000, in_count: 2, out_cents: 20000, out_count: 3 },
      { currency: "PHP", in_cents: 100000, in_count: 1, out_cents: 0, out_count: 0 },
    ],
    "PHP",
  );
  assert.deepEqual(
    rows.map((row) => [row.currency, row.inCents, row.outCents, row.leftCents, row.inCount, row.outCount]),
    [
      ["PHP", 100000, 0, 100000, 1, 0],
      ["USD", 50000, 20000, 30000, 2, 3],
    ],
    "the business currency comes first and no currency is added to another",
  );
});

test("left over is negative when expenses are bigger than payments", () => {
  const [row] = buildReportMoney(
    [{ currency: "USD", in_cents: 25000, in_count: 1, out_cents: 90000, out_count: 4 }],
    "USD",
  );
  assert.equal(row.leftCents, -65000);
  assert.equal(leftOverLine(row.leftCents), REPORT_MONEY.down);
  assert.equal(leftOverLine(0), REPORT_MONEY.even);
  assert.equal(leftOverLine(500), "");
});

test("the count lines say how many records the number came from", () => {
  assert.equal(moneyCountLine(0, "payment"), REPORT_MONEY.noPayments);
  assert.equal(moneyCountLine(0, "expense"), REPORT_MONEY.noExpenses);
  assert.equal(moneyCountLine(1, "payment"), "From 1 payment.");
  assert.equal(moneyCountLine(3, "payment"), "From 3 payments.");
  assert.equal(moneyCountLine(1, "expense"), "From 1 expense.");
  assert.equal(moneyCountLine(12, "expense"), "From 12 expenses.");
});

test("a currency with only expenses still shows, and empty rows are dropped", () => {
  const rows = buildReportMoney(
    [
      { currency: "EUR", in_cents: 0, in_count: 0, out_cents: 4000, out_count: 1 },
      { currency: "USD", in_cents: 0, in_count: 0, out_cents: 0, out_count: 0 },
      { currency: "", in_cents: 900, in_count: 1, out_cents: 0, out_count: 0 },
    ],
    "USD",
  );
  assert.deepEqual(rows.map((row) => [row.currency, row.inCents, row.outCents, row.leftCents]), [
    ["EUR", 0, 4000, -4000],
  ]);
  assert.deepEqual(buildReportMoney([], "USD"), []);
  assert.deepEqual(buildReportMoney(null, "USD"), []);
});

test("the range edges come from the business time zone month, not UTC", () => {
  const range = reportRange("this_month", "2026-12-01", "Asia/Manila");
  assert.equal(range.from, "2026-12-01");
  assert.equal(range.to, "2026-12-31");
  assert.equal(range.startIso, "2026-11-30T16:00:00.000Z");
  assert.equal(range.endIso, "2026-12-31T16:00:00.000Z");

  const last = reportRange("last_month", "2026-01-05", "Asia/Manila");
  assert.equal(last.from, "2025-12-01");
  assert.equal(last.to, "2025-12-31");
  assert.equal(last.startIso, "2025-11-30T16:00:00.000Z");
});

test("the title follows the chosen range and the presses follow the lists", () => {
  assert.equal(reportMoneyTitle("This month"), "Money this month");
  assert.equal(reportMoneyTitle("Last month"), "Money last month");
  assert.equal(reportMoneyTitle("This quarter"), "Money this quarter");
  assert.equal(reportMoneyTitle(""), "Money this month");
  assert.equal(reportMoneyPaymentsHref("this-month"), "/invoices?range=this-month&filter=payments");
  assert.equal(reportMoneyExpensesHref("this-month"), "/expenses?filter=this-month");
  assert.equal(reportMoneyExpensesHref("last-month"), "/expenses?filter=last-month");
  assert.equal(reportMoneyExpensesHref("this-quarter"), "/expenses");
  assert.equal(reportMoneyExpensesHref("this-year"), "/expenses");
});

test("the card shows three numbers per currency, the minus sign and the presses", () => {
  const rows = buildReportMoney(
    [
      { currency: "USD", in_cents: 50000, in_count: 2, out_cents: 90000, out_count: 4 },
      { currency: "PHP", in_cents: 100000, in_count: 1, out_cents: 0, out_count: 0 },
    ],
    "USD",
  );
  const html = renderToStaticMarkup(
    createElement(MoneySummaryCard, {
      title: "Money this month",
      rows,
      paymentsHref: "/invoices?range=this-month&filter=payments",
      expensesHref: "/expenses?filter=this-month",
    }),
  );
  const inAt = html.indexOf(REPORT_MONEY.moneyIn);
  const outAt = html.indexOf(REPORT_MONEY.spending);
  const leftAt = html.indexOf(REPORT_MONEY.kept);
  assert.ok(inAt >= 0 && outAt > inAt && leftAt > outAt, "the three numbers follow the asked order");
  assert.match(html, /Money this month/);
  assert.match(html, /\$500/);
  assert.match(html, /\$900/);
  assert.match(html, /-\$400/, "left over keeps the minus sign");
  assert.match(html, /Down\. You spent more than came in\./);
  assert.match(html, /From 2 payments\./);
  assert.match(html, /From 4 expenses\./);
  assert.match(html, /href="\/invoices\?range=this-month&amp;filter=payments"/);
  assert.match(html, /href="\/expenses\?filter=this-month"/);
  assert.match(html, /PHP/);
  assert.match(html, /USD/);
  assert.match(html, /min-h-11/);
  assert.match(html, /Money in from clients, minus what you spent\./, "the plain line under the block");
  assert.doesNotMatch(html, /profit|net income/i, "never called profit");

  const emptyHtml = renderToStaticMarkup(
    createElement(MoneySummaryCard, {
      title: "Money this month",
      rows: [],
      paymentsHref: "/invoices?range=this-month&filter=payments",
      expensesHref: "/expenses?filter=this-month",
    }),
  );
  assert.match(emptyHtml, new RegExp(REPORT_MONEY.noActivity.replace(/\./g, "\\.")));
  assert.doesNotMatch(emptyHtml, /<dt[^>]*>Money in/);
});

test("the reports page renders the block from one read and keeps the older cards", () => {
  const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
  assert.match(page, /getReportMoney\(supabase, tenant\.id, \{/);
  assert.match(page, /Promise\.all\(\[/);
  assert.match(page, /<MoneySummaryCard/);
  assert.match(page, /title=\{reportMoneyTitle\(reportRangeTitle\(slug\)\)\}/);
  assert.match(page, /title="Money in by month"/, "the old total is not shown twice");
  assert.doesNotMatch(page, /title="Money in"\n/, "the duplicate total card header is gone");
  assert.match(page, /StillOwedCard/);
  assert.match(page, /VisitsCard/);
  assert.match(page, /DealsCard/);
  assert.match(page, /IncomeCard/);
  assert.match(page, /KeptCard/);
  assert.match(page, /OwedByAgeCard/);
  assert.match(page, /TopServicesCard/);
  assert.match(page, /BookingsPipelineCard/);
});
