import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  MONEY_THIS_MONTH,
  dashboardDueLineWords,
  dashboardDueWords,
  moneyMonthTotals,
  monthBounds,
  monthsFor,
} = await import("@/lib/money-month");
const { MoneyThisMonthCard } = await import("@/components/client/MoneyThisMonthCard");

test("the six-month strip lists the last six months oldest first across a year change", () => {
  assert.deepEqual(
    monthsFor("2026-12-23").map((month) => [month.key, month.label, month.startDate]),
    [
      ["2026-07", "Jul", "2026-07-01"],
      ["2026-08", "Aug", "2026-08-01"],
      ["2026-09", "Sep", "2026-09-01"],
      ["2026-10", "Oct", "2026-10-01"],
      ["2026-11", "Nov", "2026-11-01"],
      ["2026-12", "Dec", "2026-12-01"],
    ],
  );
  assert.deepEqual(
    monthsFor("2026-02-15").map((month) => month.label),
    ["Sep", "Oct", "Nov", "Dec", "Jan", "Feb"],
  );
  assert.deepEqual(monthBounds("2026-12-23"), {
    monthStart: "2026-12-01",
    monthEnd: "2026-12-31",
  });
  assert.deepEqual(monthBounds("2026-02-15"), {
    monthStart: "2026-02-01",
    monthEnd: "2026-02-28",
  });
  assert.equal(monthBounds("2028-02-15").monthEnd, "2028-02-29");
});

test("this month counts sent and paid invoices, skips draft and void, and counts each payment once", () => {
  const totals = moneyMonthTotals({
    today: "2026-12-23",
    invoices: [
      {
        state: "sent",
        issueDate: "2026-12-01",
        totalCents: 40000,
        paidCents: 10000,
        paidByPayments: false,
        currency: "USD",
      },
      {
        state: "paid",
        issueDate: "2026-12-10",
        totalCents: 20000,
        paidCents: 20000,
        paidByPayments: true,
        currency: "USD",
      },
      {
        state: "draft",
        issueDate: "2026-12-05",
        totalCents: 70000,
        paidCents: 0,
        paidByPayments: false,
        currency: "USD",
      },
      {
        state: "void",
        issueDate: "2026-12-06",
        totalCents: 9000,
        paidCents: 0,
        paidByPayments: false,
        currency: "USD",
      },
      {
        state: "sent",
        issueDate: "2026-11-20",
        totalCents: 30000,
        paidCents: 0,
        paidByPayments: false,
        currency: "USD",
      },
    ],
    payments: [
      { amountCents: 10000, paidOn: "2026-12-05" },
      { amountCents: 20000, paidOn: "2026-12-10" },
      { amountCents: 1500, paidOn: "2026-12-23" },
      { amountCents: 5000, paidOn: "2026-12-31" },
      { amountCents: 7000, paidOn: "2026-11-15" },
      { amountCents: 3000, paidOn: "2026-07-01" },
      { amountCents: 2000, paidOn: "2026-06-30" },
    ],
  });

  assert.equal(totals.invoicedCents, 60000, "only sent and paid invoices issued this month count");
  assert.equal(totals.paidCents, 31500, "only recorded payments through today count once");
  assert.deepEqual(
    totals.months.map((month) => [month.label, month.paidCents]),
    [
      ["Jul", 3000],
      ["Aug", 0],
      ["Sep", 0],
      ["Oct", 0],
      ["Nov", 7000],
      ["Dec", 31500],
    ],
  );
});

test("due words use the business date and plain language", () => {
  const today = "2026-12-23";
  assert.equal(dashboardDueWords(today, "2026-12-20"), "3 days late");
  assert.equal(dashboardDueWords(today, "2026-12-22"), "1 day late");
  assert.equal(dashboardDueWords(today, "2026-12-23"), "due today");
  assert.equal(dashboardDueWords(today, "2026-12-24"), "due tomorrow");
  assert.equal(dashboardDueWords(today, "2026-12-30"), "due 30 Dec");
  assert.equal(dashboardDueWords(today, "2027-01-05"), "due 5 Jan");

  assert.equal(dashboardDueLineWords(today, "2026-12-20"), "Due Dec 20, 2026 · 3 days late");
  assert.equal(dashboardDueLineWords(today, "2026-12-23"), "Due Dec 23, 2026 · due today");
  assert.equal(dashboardDueLineWords(today, "2026-12-24"), "Due Dec 24, 2026 · due tomorrow");
  assert.equal(dashboardDueLineWords(today, "2026-12-30"), "due 30 Dec");
});

test("the card shows the three numbers, three unpaid links, six month bars and the empty line", () => {
  const data = {
    invoicedCents: 6000000,
    paidCents: 3150000,
    owedCents: 125000,
    hasInvoices: true,
    rows: [
      {
        id: "inv-1",
        number: "INV-0001",
        customerName: "Quinn Buyer",
        owedCents: 150000,
        dueDate: "2026-12-20",
        dueWords: "Due Dec 20, 2026 · 3 days late",
        href: "/invoices/inv-1",
      },
      {
        id: "inv-2",
        number: "INV-0002",
        customerName: null,
        owedCents: 2500,
        dueDate: "2026-12-24",
        dueWords: "Due Dec 24, 2026 · due tomorrow",
        href: "/invoices/inv-2",
      },
      {
        id: "inv-3",
        number: "INV-0003",
        customerName: "Riley Buyer",
        owedCents: 12500,
        dueDate: "2026-12-30",
        dueWords: "due 30 Dec",
        href: "/invoices/inv-3",
      },
    ],
    months: [
      { key: "2026-07", label: "Jul", paidCents: 0 },
      { key: "2026-08", label: "Aug", paidCents: 0 },
      { key: "2026-09", label: "Sep", paidCents: 0 },
      { key: "2026-10", label: "Oct", paidCents: 0 },
      { key: "2026-11", label: "Nov", paidCents: 100000 },
      { key: "2026-12", label: "Dec", paidCents: 3150000 },
    ],
  };

  const html = renderToStaticMarkup(
    createElement(MoneyThisMonthCard, { data, currency: "USD" }),
  );
  const invoicedAt = html.indexOf(MONEY_THIS_MONTH.invoiced);
  const paidAt = html.indexOf(`>${MONEY_THIS_MONTH.paid}<`);
  const owedAt = html.indexOf(MONEY_THIS_MONTH.stillOwed);
  assert.ok(invoicedAt >= 0 && paidAt > invoicedAt && owedAt > paidAt, "stats follow the asked order");
  assert.match(html, /\$60,000/);
  assert.match(html, /\$31,500/);
  assert.match(html, /\$1,250/);
  assert.match(html, /Quinn Buyer/);
  assert.match(html, /Riley Buyer/);
  assert.match(html, /No customer/);
  assert.match(html, /3 days late/);
  assert.match(html, /due tomorrow/);
  assert.match(html, /due 30 Dec/);
  assert.match(html, /href="\/invoices\/inv-1"/);
  assert.match(html, /href="\/invoices\/inv-2"/);
  assert.match(html, /href="\/invoices\/inv-3"/);
  assert.match(html, /min-h-11/);
  for (const label of ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]) {
    assert.match(html, new RegExp(`>${label}<`), `the strip shows ${label}`);
  }
  assert.match(html, new RegExp(`aria-label="${MONEY_THIS_MONTH.monthsLabel}"`));
  assert.equal((html.match(/role="img"/g) ?? []).length, 6, "one bar for each month");

  const emptyHtml = renderToStaticMarkup(
    createElement(MoneyThisMonthCard, {
      data: { ...data, hasInvoices: false, rows: [], months: data.months },
      currency: "USD",
    }),
  );
  assert.match(emptyHtml, new RegExp(MONEY_THIS_MONTH.noInvoices.replace(".", "\\.")));
  assert.match(emptyHtml, new RegExp(`href="/invoices"[^>]*>${MONEY_THIS_MONTH.openInvoices}`));
  assert.match(emptyHtml, /min-h-11/);
  assert.doesNotMatch(emptyHtml, /<dt[^>]*>Invoiced/);
  assert.doesNotMatch(emptyHtml, new RegExp(MONEY_THIS_MONTH.nextUnpaid));
  assert.doesNotMatch(emptyHtml, /\$0/);
});

test("the dashboard adds Money this month inside Overview, after the existing cards, gated on invoices", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");
  const card = readFileSync("components/client/MoneyThisMonthCard.tsx", "utf8");
  const moneyAt = page.indexOf("<MoneySection");
  const summaryAt = page.indexOf("<DashboardSummary");
  const monthAt = page.indexOf("<MoneyThisMonthSection");
  const weekAt = page.indexOf("<YourWeekSection");

  assert.ok(monthAt > moneyAt && monthAt > summaryAt, "existing cards stay in place");
  assert.ok(monthAt < weekAt, "the card stays in Overview before Your week");
  assert.match(
    page,
    /\{invoicesOn && \(\s*<div className=\{cn\("min-w-0", projectsOn \? "lg:col-span-7" : "lg:col-span-10"\)\}>\s*<Suspense fallback=\{<PanelSkeleton label="Loading money this month" compact \/>\}/,
    "the card is gated on the invoices feature and fills the row when Your week is off",
  );
  assert.match(page, /getMoneyThisMonth\(db, tenantId, today, timeZone\)/);
  assert.match(page, /const timeZone = tenant\.timezone \?\? "Asia\/Manila";/);
  assert.match(page, /const today = dateInZone\(asOf, timeZone\);/);
  assert.match(card, /description=\{MONEY_THIS_MONTH\.description\}/);
  assert.match(card, /role="img"/);
  assert.match(card, /rounded-control/);
});
