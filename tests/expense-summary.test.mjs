import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

/**
 * The four-number Expenses strip, its filter links and URL state, the month
 * turn in the business time zone, the empty lines and the missing-receipt total.
 */

const { ExpenseListSummary } = await import("@/components/client/expenses/ExpenseListSummary");
const {
  EXPENSE_LIST_EMPTY,
  EXPENSE_STRIP,
  EXPENSE_STRIP_FILTERS,
  expenseCountWords,
  expenseListHref,
  expenseRepeatWords,
  expenseStripEmptyLine,
  expenseStripHref,
  expenseStripLabel,
  expenseStripMonths,
  expenseStripSummary,
} = await import("@/lib/expense-list");
const { dateInZone } = await import("@/lib/booking");
const { formatMoney } = await import("@/lib/utils/money");

const MONTH_ROWS = [
  { spentOn: "2026-12-01", currency: "PHP", amountCents: 100000, rowCount: 1 },
  { spentOn: "2026-12-15", currency: "PHP", amountCents: 50000, rowCount: 1 },
  { spentOn: "2026-11-30", currency: "PHP", amountCents: 70000, rowCount: 2 },
  { spentOn: "2026-12-02", currency: "USD", amountCents: 9999, rowCount: 1 },
  { spentOn: "2027-01-01", currency: "PHP", amountCents: 20000, rowCount: 1 },
];
const MISSING_ROWS = [
  { currency: "PHP", totalCents: 45000, rowCount: 2 },
  { currency: "USD", totalCents: 999 },
];
const REPEAT_ROWS = [
  { currency: "PHP", ruleCount: 2, monthlyCents: 300000 },
  { currency: "USD", ruleCount: 1, monthlyCents: 5000 },
];

const ZERO_SUMMARY = {
  thisMonthCents: 0,
  thisMonthCount: 0,
  lastMonthCents: 0,
  missingReceiptCents: 0,
  recurringCount: 0,
  recurringMonthlyCents: 0,
  paidAndUnpaidCents: 0,
  paidAndUnpaidCount: 0,
};

test("the four strip numbers follow their rules with fixtures in the business currency", () => {
  const summary = expenseStripSummary({
    monthRows: MONTH_ROWS,
    missingReceiptRows: MISSING_ROWS,
    repeatRows: REPEAT_ROWS,
    today: "2026-12-14",
    currency: "PHP",
  });
  assert.deepEqual(summary, {
    thisMonthCents: 150000,
    thisMonthCount: 2,
    lastMonthCents: 70000,
    missingReceiptCents: 45000,
    recurringCount: 2,
    recurringMonthlyCents: 300000,
    paidAndUnpaidCents: 240000,
    paidAndUnpaidCount: 5,
  });
  assert.deepEqual(
    expenseStripSummary({
      monthRows: [],
      missingReceiptRows: [],
      repeatRows: [],
      today: "2026-12-14",
      currency: "PHP",
    }),
    ZERO_SUMMARY,
  );
});

test("the month turns on the business day behind and ahead of UTC", () => {
  const instant = new Date("2026-12-31T20:00:00Z");
  const manilaToday = dateInZone(instant, "Asia/Manila");
  const laToday = dateInZone(instant, "America/Los_Angeles");
  const utcToday = dateInZone(instant, "UTC");
  assert.equal(manilaToday, "2027-01-01");
  assert.equal(laToday, "2026-12-31");
  assert.equal(utcToday, "2026-12-31");

  assert.deepEqual(expenseStripMonths(manilaToday), {
    thisMonth: "2027-01",
    lastMonth: "2026-12",
    thisMonthStart: "2027-01-01",
    nextMonthStart: "2027-02-01",
    lastMonthStart: "2026-12-01",
  });

  const ahead = expenseStripSummary({
    monthRows: MONTH_ROWS,
    missingReceiptRows: MISSING_ROWS,
    repeatRows: REPEAT_ROWS,
    today: manilaToday,
    currency: "PHP",
  });
  assert.equal(ahead.thisMonthCents, 20000, "the Jan 1 row is this month in Manila");
  assert.equal(ahead.thisMonthCount, 1);
  assert.equal(ahead.lastMonthCents, 150000, "the Dec rows are last month in Manila");

  const behind = expenseStripSummary({
    monthRows: MONTH_ROWS,
    missingReceiptRows: MISSING_ROWS,
    repeatRows: REPEAT_ROWS,
    today: laToday,
    currency: "PHP",
  });
  assert.equal(behind.thisMonthCents, 150000, "the Dec rows are still this month in Los Angeles");
  assert.equal(behind.thisMonthCount, 2);
  assert.equal(behind.lastMonthCents, 70000, "the Nov 30 row is last month in Los Angeles");
});

test("the strip shows all four money numbers, including zero, with labels and counts", () => {
  const html = renderToStaticMarkup(
    createElement(ExpenseListSummary, {
      summary: {
        thisMonthCents: 150000,
        thisMonthCount: 2,
        lastMonthCents: 70000,
        missingReceiptCents: 0,
        recurringCount: 2,
        recurringMonthlyCents: 300000,
        paidAndUnpaidCents: 165000,
        paidAndUnpaidCount: 4,
      },
      currency: "PHP",
    }),
  );
  for (const item of EXPENSE_STRIP) assert.ok(html.includes(item.label), item.label);
  assert.ok(html.includes(formatMoney(1500, "PHP")));
  assert.ok(html.includes("2 expenses"));
  assert.ok(html.includes(formatMoney(700, "PHP")));
  assert.ok(html.includes(formatMoney(0, "PHP")), "a zero number still shows");
  assert.ok(html.includes(formatMoney(3000, "PHP")));
  assert.ok(html.includes("2 repeat rules"));
  assert.equal((html.match(/<a /g) ?? []).length, 5);
  assert.match(html, /rounded-control/);
  assert.match(html, /min-h-11/);
  assert.equal(html.includes("shadow"), false);

  const zeroHtml = renderToStaticMarkup(
    createElement(ExpenseListSummary, { summary: ZERO_SUMMARY, currency: "PHP" }),
  );
  assert.equal((zeroHtml.match(/<a /g) ?? []).length, 5, "every press remains when all are zero");
  assert.equal((zeroHtml.match(new RegExp(formatMoney(0, "PHP").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) ?? []).length, 5);
  assert.ok(zeroHtml.includes("0 expenses"));
  assert.ok(zeroHtml.includes("0 repeat rules"));
});

test("a strip press filters the list and keeps the filter in the URL; a second press clears it", () => {
  const hrefs = Object.fromEntries(
    EXPENSE_STRIP_FILTERS.map((filter) => [
      filter,
      expenseStripHref({ filter, active: false }),
    ]),
  );
  assert.equal(hrefs["this-month"], "/expenses?filter=this-month");
  assert.equal(hrefs["last-month"], "/expenses?filter=last-month");
  assert.equal(hrefs["missing-receipt"], "/expenses?filter=missing-receipt");
  assert.equal(hrefs.recurring, "/expenses?filter=recurring");
  assert.equal(hrefs["paid-and-unpaid"], "/expenses?filter=paid-and-unpaid");
  assert.equal(
    expenseStripHref({ filter: "recurring", active: true }),
    "/expenses",
    "pressing the active filter clears it from the URL",
  );
  assert.equal(expenseListHref({ filter: "recurring", page: 2 }), "/expenses?filter=recurring&page=2");
  assert.equal(expenseListHref({}), "/expenses");
  assert.equal(expenseStripLabel("this-month"), "This month");
  assert.equal(expenseStripLabel("last-month"), "Last month");
  assert.equal(expenseStripLabel("missing-receipt"), "Missing a receipt");
  assert.equal(expenseStripLabel("recurring"), "Recurring");
  assert.equal(expenseStripLabel("paid-and-unpaid"), "Paid and not paid yet");

  const activeHtml = renderToStaticMarkup(
    createElement(ExpenseListSummary, {
      summary: ZERO_SUMMARY,
      currency: "PHP",
      activeFilter: "missing-receipt",
    }),
  );
  assert.match(activeHtml, /aria-current="true"/);
  assert.match(activeHtml, /href="\/expenses"/, "the active press links to the cleared URL");
  assert.match(activeHtml, /href="\/expenses\?filter=this-month"/);
  assert.match(activeHtml, /href="\/expenses\?filter=last-month"/);
  assert.match(activeHtml, /href="\/expenses\?filter=recurring"/);
});

test("zero numbers show a plain empty line for each filter and the missing-receipt total is exact", () => {
  assert.equal(expenseStripEmptyLine("this-month"), "No expenses this month.");
  assert.equal(expenseStripEmptyLine("last-month"), "No expenses last month.");
  assert.equal(expenseStripEmptyLine("missing-receipt"), "No expenses are missing a receipt.");
  assert.equal(expenseStripEmptyLine("recurring"), "No repeat rules yet.");
  assert.equal(expenseStripEmptyLine("paid-and-unpaid"), "No expense or bill yet.");
  assert.equal(EXPENSE_LIST_EMPTY.none, "No expenses yet. Add the first one to see what a job really earned.");
  assert.equal(expenseCountWords(0), "0 expenses");
  assert.equal(expenseCountWords(1), "1 expense");
  assert.equal(expenseCountWords(4), "4 expenses");
  assert.equal(expenseRepeatWords(1), "1 repeat rule");
  assert.equal(expenseRepeatWords(3), "3 repeat rules");

  const summary = expenseStripSummary({
    monthRows: [],
    missingReceiptRows: MISSING_ROWS,
    repeatRows: [],
    today: "2026-12-14",
    currency: "PHP",
  });
  assert.equal(summary.missingReceiptCents, 45000, "only the business currency is totalled");
});

test("the Expenses page reads the grouped views, keeps URL filters and shows the plain failure card", () => {
  const page = readFileSync("app/(client)/expenses/page.tsx", "utf8");
  const panel = readFileSync("components/client/expenses/ExpensesPanel.tsx", "utf8");
  const db = readFileSync("lib/db/expenses.ts", "utf8");
  const strip = readFileSync("components/client/expenses/ExpenseListSummary.tsx", "utf8");
  const list = readFileSync("lib/expense-list.ts", "utf8");
  const migration = readFileSync("supabase/migrations/20261223300000_expense_strip_totals.sql", "utf8");

  assert.match(page, /listExpenseMonthTotals\(supabase, tenant\.id\)/);
  assert.match(page, /listExpenseMissingReceiptTotals\(supabase, tenant\.id\)/);
  assert.match(page, /listExpenseRepeatRules\(supabase, tenant\.id\)/);
  assert.match(page, /todayIn\(tenant\.timezone \?\? "Asia\/Manila"\)/);
  assert.match(page, /<ExpenseListSummary/);
  assert.match(page, /Showing:/);
  assert.match(page, /clear the filter/);
  assert.match(page, /activeFilter=\{filter\}/);
  assert.match(page, /emptyLine=\{stripEmpty \?\? undefined\}/);
  assert.match(page, /logPageFailure\(missing\.error/);
  assert.match(page, /logPageFailure\(repeats\.error/);
  assert.match(page, /PanelError/);
  assert.match(
    page,
    /filter: filter \?\? undefined,\s*category: categoryKey \?\? undefined,\s*search: searchQuery \|\| undefined,\s*today,/,
  );
  assert.equal(page.includes('from("expenses")'), false, "the page reads expenses through db readers only");
  assert.match(db, /if \(options\.filter === "this-month"\)/);
  assert.match(db, /options\.filter === "last-month"/);
  assert.match(db, /options\.filter === "missing-receipt"/);
  assert.match(db, /options\.filter === "recurring"/);
  assert.match(db, /\.is\("receipt_key", null\)/);
  assert.match(db, /\.neq\("repeat_rule", "none"\)/);
  assert.match(db, /\.is\("repeat_stopped_at", null\)/);
  assert.match(db, /\.is\("repeat_source_id", null\)/);
  assert.match(db, /export async function listExpenseMissingReceiptTotals/);
  assert.match(db, /export async function listExpenseRepeatRules/);
  assert.match(db, /from\("expense_missing_receipt_totals"\)/);
  assert.match(db, /from\("expense_repeat_totals"\)/);
  assert.match(db, /from\("expense_month_category_totals"\)/);
  assert.match(db, /rowCount: Number\(row\.row_count \?\? 0\)/);
  assert.match(db, /\.eq\("tenant_id", tenantId\)/);
  assert.equal(db.includes(".limit(2000)"), false, "no expense strip reader caps the rows");
  assert.match(panel, /expenseListHref\(\{ filter, page: index \}\)/);
  assert.match(panel, /emptyLine \?\? EXPENSE\.empty/);
  assert.match(panel, /<DownloadCsvButton kind="expenses" params=\{\{ filter: filter \?\? undefined \}\} \/>/);
  assert.match(strip, /aria-current/);
  assert.equal(strip.includes("shadow"), false, "the strip has no shadow");
  assert.equal(list.includes("supabase"), false, "the strip helper is pure");
  assert.match(migration, /create or replace view public\.expense_missing_receipt_totals/);
  assert.match(migration, /create or replace view public\.expense_repeat_totals/);
  assert.match(migration, /security_invoker = true/);
  assert.match(migration, /grant select on public\.expense_missing_receipt_totals to authenticated/);
  assert.match(migration, /grant select on public\.expense_repeat_totals to authenticated/);
  assert.match(migration, /notify pgrst, 'reload schema'/);
});
