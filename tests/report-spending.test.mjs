import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  SPENDING,
  buildSpending,
  spendingCategoryHref,
  spendingMonths,
} from "@/lib/report-spending";

const TODAY = "2027-03-15";

function month(monthStart, category, amountCents, currency = "PHP") {
  return { monthStart, category, amountCents, currency };
}

test("each stretch covers the right months and the same stretch before", () => {
  assert.deepEqual(spendingMonths(TODAY, "this_month"), {
    months: ["2027-03"],
    previous: ["2027-02"],
  });
  assert.deepEqual(spendingMonths(TODAY, "last_3"), {
    months: ["2027-01", "2027-02", "2027-03"],
    previous: ["2026-10", "2026-11", "2026-12"],
  });
  assert.deepEqual(spendingMonths(TODAY, "this_year"), {
    months: ["2027-01", "2027-02", "2027-03"],
    previous: ["2026-01", "2026-02", "2026-03"],
  });
  assert.deepEqual(spendingMonths("2027-01-05", "last_3").previous, [
    "2026-08",
    "2026-09",
    "2026-10",
  ]);
});

test("rows are biggest first, with a whole share of the stretch", () => {
  const summary = buildSpending(
    [
      month("2027-01", "software", 600000),
      month("2027-02", "hosting", 200000),
      month("2027-03", "software", 640000),
      month("2027-03", "office", 160000),
    ],
    { today: TODAY, stretch: "last_3", currency: "PHP" },
  );
  assert.equal(summary.totalCents, 1600000);
  assert.deepEqual(
    summary.shareRows.map((row) => [row.key, row.amountCents, row.sharePercent]),
    [
      ["software", 1240000, 78],
      ["hosting", 200000, 13],
      ["office", 160000, 10],
    ],
  );
  assert.equal(summary.rows[0].href, "/expenses?category=software&range=last_3");
});

test("the biggest change is named against the same stretch before", () => {
  const summary = buildSpending(
    [
      month("2027-01", "software", 500000),
      month("2026-11", "software", 80000),
    ],
    { today: TODAY, stretch: "last_3", currency: "PHP" },
  );
  assert.equal(
    summary.change,
    "You spent ₱4,200.00 more on Software and tools than the 3 months before.",
  );
});

test("a small difference reads as close, and an empty stretch has no change line", () => {
  const close = buildSpending([month("2027-03", "software", 100000), month("2027-02", "software", 100000)], {
    today: TODAY,
    stretch: "this_month",
    currency: "PHP",
  });
  assert.equal(close.change, SPENDING.close);

  const empty = buildSpending([], { today: TODAY, stretch: "this_month", currency: "PHP" });
  assert.equal(empty.rows.length, 0);
  assert.equal(empty.change, null);
  assert.equal(SPENDING.empty, "You have not recorded any spending in this stretch.");
});

test("another currency is named and never counted", () => {
  const summary = buildSpending(
    [month("2027-03", "software", 100000), month("2027-03", "ads", 900000, "USD")],
    { today: TODAY, stretch: "this_month", currency: "PHP" },
  );
  assert.equal(summary.totalCents, 100000);
  assert.deepEqual(summary.otherCurrencies, ["USD"]);
  assert.equal(summary.quietLine, "Expenses in USD are not counted.");
});

test("a row keeps its stretch in the Expenses link", () => {
  assert.equal(spendingCategoryHref("hosting", "this_year"), "/expenses?category=hosting&range=this_year");
  assert.equal(spendingCategoryHref("", "this_month"), "/expenses?range=this_month");
});
