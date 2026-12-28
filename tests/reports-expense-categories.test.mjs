import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  REPORT_EXPENSE_CATEGORIES,
  REPORT_EXPENSE_CATEGORIES_ROWS,
  buildExpenseCategorySummary,
  expenseCategoryHeadline,
  expenseCategoryHref,
} = await import("@/lib/report-expense-categories");
const { ExpenseCategoriesCard } = await import("@/components/client/reports/ExpenseCategoriesCard");

const WINDOW = { from: "2026-09-30", to: "2026-12-28", currency: "USD" };

test("the expenses group by category, biggest money first", () => {
  const summary = buildExpenseCategorySummary(
    [
      { spentOn: "2026-12-01", category: "software", currency: "USD", amountCents: 48000 },
      { spentOn: "2026-11-20", category: "Software", currency: "USD", amountCents: 2000 },
      { spentOn: "2026-12-05", category: "travel", currency: "USD", amountCents: 30000 },
      { spentOn: "2026-10-10", category: "software ", currency: "USD", amountCents: 10000 },
      { spentOn: "2026-09-01", category: "travel", currency: "USD", amountCents: 500 },
      { spentOn: "2026-07-01", category: "travel", currency: "USD", amountCents: 99999 },
      { spentOn: "2026-12-02", category: "software", currency: "EUR", amountCents: 50000 },
    ],
    WINDOW,
  );
  assert.deepEqual(
    summary.rows.map((row) => [row.label, row.amountCents]),
    [
      ["Software and tools", 60000],
      ["Travel", 30000],
    ],
    "one row per category, and an old and foreign expense stay out",
  );
  assert.equal(summary.totalCents, 90000);
  assert.deepEqual(summary.otherCurrencies, ["EUR"]);
  assert.equal(summary.othersCount, 0);
});

test("the share is a whole percentage of the total", () => {
  const summary = buildExpenseCategorySummary(
    [
      { spentOn: "2026-12-01", category: "software", currency: "USD", amountCents: 48000 },
      { spentOn: "2026-12-02", category: "travel", currency: "USD", amountCents: 24000 },
      { spentOn: "2026-12-03", category: "office", currency: "USD", amountCents: 52000 },
    ],
    WINDOW,
  );
  assert.deepEqual(
    summary.rows.map((row) => row.sharePercent),
    [42, 39, 19],
    "52, 48 and 24 of 124 units round to 42, 39 and 19",
  );
  assert.equal(
    summary.rows.reduce((sum, row) => sum + row.sharePercent, 0),
    100,
    "each share is a whole percentage of the total",
  );
});

test("the top five show and the rest sit on the Other row", () => {
  const categories = ["a", "b", "c", "d", "e", "f", "g"];
  const summary = buildExpenseCategorySummary(
    categories.map((category, index) => ({
      spentOn: "2026-12-01",
      category,
      currency: "USD",
      amountCents: (10 - index) * 1000,
    })),
    WINDOW,
  );
  assert.equal(REPORT_EXPENSE_CATEGORIES_ROWS, 5);
  assert.equal(summary.rows.length, 5);
  assert.equal(summary.othersCount, 2);
  assert.equal(summary.othersCents, 9000, "the two smallest add to 5,000 and 4,000");

  const html = renderToStaticMarkup(
    createElement(ExpenseCategoriesCard, { data: summary, currency: "USD" }),
  );
  assert.ok(html.includes("Other"));
  assert.ok(html.includes("$90.00"));
  assert.ok(html.includes('href="/expenses"'));
});

test("the headline is one plain line with the existing money format", () => {
  assert.equal(
    expenseCategoryHeadline(124000, { label: "Software", amountCents: 48000 }, "USD"),
    "$1,240.00 spent in the last 90 days. Most of it went to Software, $480.00.",
  );
  assert.equal(expenseCategoryHeadline(0, null, "USD"), null);
});

test("each row links to the Expenses page with the filter it already reads", () => {
  assert.equal(expenseCategoryHref("software"), "/expenses?category=software");
  assert.equal(expenseCategoryHref(""), "/expenses");

  const page = readFileSync("app/(client)/expenses/page.tsx", "utf8");
  assert.ok(page.includes("params.category"), "the page reads a category filter");
  assert.ok(page.includes("category: categoryKey ?? undefined"));
});

test("an empty window shows the plain empty state and a link to Expenses", () => {
  const summary = buildExpenseCategorySummary([], WINDOW);
  assert.equal(summary.rows.length, 0);
  assert.equal(summary.headline, null);
  const html = renderToStaticMarkup(
    createElement(ExpenseCategoriesCard, { data: summary, currency: "USD" }),
  );
  assert.ok(html.includes(REPORT_EXPENSE_CATEGORIES.empty));
  assert.ok(html.includes('href="/expenses"'));
  assert.ok(html.includes(REPORT_EXPENSE_CATEGORIES.expensesLink));
});

test("Reports shows the block only to roles that see money, from one bounded read", () => {
  const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
  assert.ok(page.includes("canSeeMoney(role) &&"));
  assert.ok(page.includes("getExpenseCategories("));
  assert.ok(page.includes("<ExpenseCategoriesCard"));

  const reader = readFileSync("lib/db/report-expense-categories.ts", "utf8");
  assert.equal((reader.match(/from\("expenses"\)/g) ?? []).length, 1, "one read for the block");
  assert.ok(reader.includes("buildExpenseCategorySummary("));
});
