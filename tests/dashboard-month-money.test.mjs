import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  DASHBOARD_MONTH_MONEY,
  businessMoneyRow,
  dashboardMonthMoneyWords,
} = await import("@/lib/dashboard-month-money");
const { DashboardMonthMoneyCard } = await import(
  "@/components/client/DashboardMonthMoneyCard"
);
const { REPORT_MONEY } = await import("@/lib/report-money");

const rows = [
  {
    currency: "USD",
    inCents: 100000,
    outCents: 20000,
    leftCents: 80000,
    inCount: 1,
    outCount: 1,
    refundedCents: 0,
  },
  {
    currency: "PHP",
    inCents: 12000000,
    outCents: 3000000,
    leftCents: 8200000,
    inCount: 2,
    outCount: 1,
    refundedCents: 800000,
  },
];

test("the card uses the business currency row and the Reports left-over rule", () => {
  assert.equal(businessMoneyRow(rows, "PHP")?.currency, "PHP");
  assert.equal(businessMoneyRow(rows, "php")?.currency, "PHP");
  assert.equal(businessMoneyRow(rows, "EUR"), null, "another currency is never shown here");
  assert.equal(businessMoneyRow(rows, null)?.currency, "USD", "with no business currency the first row is used");

  const words = dashboardMonthMoneyWords({
    rows,
    owedCents: 4600000,
    oldest: { clientName: "Ana Studio", daysLate: 74 },
    currency: "PHP",
  });
  assert.equal(words.moved, true);
  assert.equal(words.inLine, "₱120,000.00 came in");
  assert.equal(words.backLine, "₱8,000.00 went back");
  assert.equal(words.outLine, "₱30,000.00 went out");
  assert.equal(words.owedLine, "₱46,000.00 is owed to you");
  assert.equal(words.oldestLine, "Oldest: Ana Studio, 74 days late.");
  assert.equal(words.monthLine, "You kept ₱82,000.00 so far.");
  assert.equal(words.emptyLine, null);
});

test("the refund line shows only with a refund and a down month reads down", () => {
  const up = dashboardMonthMoneyWords({
    rows: [{ ...rows[1], leftCents: 9000000, refundedCents: 0 }],
    owedCents: 0,
    oldest: null,
    currency: "PHP",
  });
  assert.equal(up.backLine, null, "no refund line at zero");
  assert.equal(up.monthLine, "You kept ₱90,000.00 so far.");
  assert.equal(up.owedLine, "₱0.00 is owed to you");
  assert.equal(up.oldestLine, null);

  const down = dashboardMonthMoneyWords({
    rows: [
      {
        currency: "PHP",
        inCents: 2000000,
        outCents: 6000000,
        leftCents: -4000000,
        inCount: 1,
        outCount: 1,
        refundedCents: 0,
      },
    ],
    owedCents: 0,
    oldest: null,
    currency: "PHP",
  });
  assert.equal(down.monthLine, "You are ₱40,000.00 down so far.");

  const even = dashboardMonthMoneyWords({
    rows: [
      {
        currency: "PHP",
        inCents: 3000000,
        outCents: 3000000,
        leftCents: 0,
        inCount: 1,
        outCount: 1,
        refundedCents: 0,
      },
    ],
    owedCents: 0,
    oldest: null,
    currency: "PHP",
  });
  assert.equal(even.monthLine, REPORT_MONEY.even);
});

test("a month with no money shows the empty line and keeps the owed line when money is owed", () => {
  const empty = dashboardMonthMoneyWords({
    rows: [],
    owedCents: 0,
    oldest: null,
    currency: "PHP",
  });
  assert.equal(empty.moved, false);
  assert.equal(empty.emptyLine, "No money has moved this month yet.");
  assert.equal(empty.inLine, null);
  assert.equal(empty.backLine, null);
  assert.equal(empty.outLine, null);
  assert.equal(empty.monthLine, null);
  assert.equal(empty.owedLine, null);
  assert.equal(empty.oldestLine, null);

  const otherCurrencyOnly = dashboardMonthMoneyWords({
    rows: [rows[0]],
    owedCents: 4600000,
    oldest: { clientName: "Ana Studio", daysLate: 74 },
    currency: "PHP",
  });
  assert.equal(otherCurrencyOnly.emptyLine, "No money has moved this month yet.");
  assert.equal(otherCurrencyOnly.owedLine, "₱46,000.00 is owed to you", "owed follows the business currency");
  assert.equal(otherCurrencyOnly.oldestLine, "Oldest: Ana Studio, 74 days late.");

  const noClient = dashboardMonthMoneyWords({
    rows,
    owedCents: 50000,
    oldest: { clientName: null, daysLate: 1 },
    currency: "PHP",
  });
  assert.equal(noClient.oldestLine, "Oldest: No customer, 1 day late.");
});

test("the card shows the lines in order, both links and the empty state with the same links", () => {
  const html = renderToStaticMarkup(
    createElement(DashboardMonthMoneyCard, {
      rows,
      owedCents: 4600000,
      oldest: { clientName: "Ana Studio", daysLate: 74 },
      currency: "PHP",
    }),
  );
  assert.match(html, />Your money this month</);
  const at = (text) => html.indexOf(text);
  const order = [
    "₱120,000.00 came in",
    "₱8,000.00 went back",
    "₱30,000.00 went out",
    "₱46,000.00 is owed to you",
    "Oldest: Ana Studio, 74 days late.",
    "You kept ₱82,000.00 so far.",
    "See your reports",
    "See what is owed",
  ];
  for (let index = 1; index < order.length; index += 1) {
    assert.ok(at(order[index - 1]) >= 0, `${order[index - 1]} is on the card`);
    assert.ok(at(order[index - 1]) < at(order[index]), `${order[index - 1]} comes before ${order[index]}`);
  }
  assert.match(html, /href="\/reports"/);
  assert.match(html, /href="\/reports\?view=owed"/);
  assert.match(html, /min-h-11/);
  assert.match(html, /rounded-control/);
  assert.doesNotMatch(html, /shadow/);

  const emptyHtml = renderToStaticMarkup(
    createElement(DashboardMonthMoneyCard, {
      rows: [],
      owedCents: 0,
      oldest: null,
      currency: "PHP",
    }),
  );
  assert.match(emptyHtml, /No money has moved this month yet\./);
  assert.match(emptyHtml, /href="\/reports"/);
  assert.match(emptyHtml, /href="\/reports\?view=owed"/);
  assert.doesNotMatch(emptyHtml, /₱|\$/, "no amount lines in the empty month");
  assert.doesNotMatch(emptyHtml, /You kept|down so far/);
});

test("the dashboard adds the card at the top of Overview, gated on money roles and features", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");
  assert.match(page, /import \{ can, canSeeMoney \} from "@\/lib\/auth\/roles"/);
  assert.match(page, /invoicesOn && reporting && canSeeMoney\(role\)/);
  assert.match(page, /getReportMoney\(db, tenantId, \{ from: range\.from, to: range\.to, currency \}\)/);
  assert.match(page, /getMoneyAtAGlance\(db, tenantId, today\)/);
  assert.match(page, /reportRange\("this_month", today, timeZone\)/);
  assert.match(page, /<DashboardMonthMoneyCard/);

  const overviewAt = page.indexOf('aria-labelledby="dashboard-overview-heading"');
  const cardAt = page.indexOf("<YourMoneyThisMonthSection");
  const moneyAt = page.indexOf("<MoneySection");
  const monthAt = page.indexOf("<MoneyThisMonthSection");
  assert.ok(overviewAt >= 0 && overviewAt < cardAt, "the card opens Overview");
  assert.ok(cardAt < moneyAt && moneyAt < monthAt, "the other money cards keep their order");

  const helper = readFileSync("lib/dashboard-month-money.ts", "utf8");
  assert.ok(helper.includes("row.leftCents"), "the kept sentence follows the Reports left-over number");
  assert.ok(helper.includes("No money has moved this month yet."));
  assert.ok(helper.includes("See your reports"));
  assert.ok(helper.includes("See what is owed"));
  assert.equal(DASHBOARD_MONTH_MONEY.title, "Your money this month");
});
