import { test } from "bun:test";
import assert from "node:assert/strict";
import { YEAR_MONTHS, buildYearMonths } from "@/lib/year-months";

const months = Array.from({ length: 12 }, (_, index) => ({
  key: `2026-${String(index + 1).padStart(2, "0")}`,
  label: [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ][index],
}));

test("the year keeps twelve rows, one scale and the best and heaviest month", () => {
  const facts = buildYearMonths(
    months,
    [
      {
        currency: "PHP",
        months: [
          { key: "2026-03", label: "March", inCents: 12000000, outCents: 0 },
          { key: "2026-07", label: "July", inCents: 0, outCents: 4000000 },
        ],
      },
    ],
    "PHP",
  );
  assert.equal(facts.empty, false);
  const row = facts.currencies[0];
  assert.equal(row.rows.length, 12);
  assert.equal(row.rows[0].inWords, "₱0.00");
  assert.equal(row.rows[0].inPercent, 0);
  assert.equal(row.rows[2].inPercent, 100);
  assert.equal(row.rows[6].outPercent, 33);
  assert.equal(row.best, "Your best month was March, ₱120,000.00.");
  assert.equal(row.heaviest, "Your heaviest month for spending was July, ₱40,000.00.");
});

test("ties go to the earlier month and an empty year says its plain line", () => {
  const facts = buildYearMonths(
    months,
    [
      {
        currency: "PHP",
        months: [
          { key: "2026-05", label: "May", inCents: 500000, outCents: 200000 },
          { key: "2026-09", label: "September", inCents: 500000, outCents: 200000 },
        ],
      },
    ],
    "PHP",
  );
  assert.equal(facts.currencies[0].best, "Your best month was May, ₱5,000.00.");
  assert.equal(
    facts.currencies[0].heaviest,
    "Your heaviest month for spending was May, ₱2,000.00.",
  );

  const empty = buildYearMonths(months, [{ currency: "PHP", months: [] }], "PHP");
  assert.equal(empty.empty, true);
  assert.equal(YEAR_MONTHS.empty, "No money moved this year.");
});

test("two currencies stay two blocks with the business currency first", () => {
  const facts = buildYearMonths(
    months,
    [
      { currency: "USD", months: [{ key: "2026-02", label: "February", inCents: 100, outCents: 0 }] },
      { currency: "PHP", months: [{ key: "2026-01", label: "January", inCents: 200, outCents: 0 }] },
    ],
    "PHP",
  );
  assert.equal(facts.currencies.length, 2);
  assert.equal(facts.currencies[0].currency, "PHP");
  assert.equal(facts.currencies[0].rows.length, 12);
  assert.equal(facts.currencies[1].rows.length, 12);
});
