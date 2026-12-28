import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  MONEY_CALENDAR,
  buildCalendarGrid,
  calendarDayTotalWords,
  calendarLeadingBlanks,
  calendarMonth,
  calendarTotals,
  moneyCalendarEmpty,
  parseCalendarMonthKey,
  shiftMonthKey,
} from "@/lib/money-calendar";

const DEC = calendarMonth("2026-12");

const events = [
  { id: "in-1", kind: "in", day: "2026-12-03", currency: "PHP", cents: 2000000, clientName: "Ana Cruz", detail: "INV-0007" },
  { id: "back-1", kind: "back", day: "2026-12-12", currency: "PHP", cents: 800000, clientName: "Ben Reyes", detail: "INV-0003" },
  { id: "out-1", kind: "out", day: "2026-12-15", currency: "PHP", cents: 1500000, clientName: null, detail: "Hosting" },
];

test("the month opens on this month, moves by arrows and has 31 days for December", () => {
  assert.equal(parseCalendarMonthKey(null, "2026-12-28"), "2026-12");
  assert.equal(parseCalendarMonthKey("nonsense", "2026-12-28"), "2026-12");
  assert.equal(parseCalendarMonthKey("2026-11", "2026-12-28"), "2026-11");
  assert.equal(shiftMonthKey("2026-12", 1), "2027-01");
  assert.equal(shiftMonthKey("2026-01", -1), "2025-12");
  assert.equal(DEC.from, "2026-12-01");
  assert.equal(DEC.to, "2026-12-31");
  assert.equal(DEC.label, "December 2026");
  assert.equal(calendarLeadingBlanks("2026-12-01"), 1, "1 December 2026 is a Tuesday");
});

test("each marked day carries small marks and a day total, empty days stay empty", () => {
  const cells = buildCalendarGrid(DEC, events, "PHP");
  assert.equal(cells.length, 31);
  const third = cells[2];
  assert.equal(third.day, "2026-12-03");
  assert.equal(third.isMarked, true);
  assert.deepEqual(third.totalsWords, ["₱20,000.00"]);
  const twelfth = cells[11];
  assert.deepEqual(twelfth.events.map((event) => event.kind), ["back"]);
  assert.deepEqual(twelfth.totalsWords, ["-₱8,000.00"]);
  const fourth = cells[3];
  assert.equal(fourth.isMarked, false);
  assert.deepEqual(fourth.totalsWords, [], "an empty day shows no zero");
  assert.equal(calendarDayTotalWords([], "PHP"), null);
});

test("the month lines use the month page words, per currency", () => {
  const totals = calendarTotals(events, "PHP");
  assert.equal(totals.length, 1);
  assert.deepEqual(totals[0].lines, [
    "₱20,000.00 came in",
    "₱8,000.00 went back",
    "₱15,000.00 went out",
  ]);
  assert.equal(moneyCalendarEmpty(totals), false);
});

test("two currencies stay two sets of lines", () => {
  const totals = calendarTotals(
    [
      events[0],
      { ...events[2], id: "out-usd", currency: "USD", cents: 5000 },
      ...events.slice(1, 2),
    ],
    "PHP",
  );
  assert.equal(totals.length, 2);
  assert.equal(totals[0].currency, "PHP");
  assert.equal(totals[1].lines[2], "$50.00 went out");
});

test("a month with nothing says so in plain words", () => {
  const totals = calendarTotals([], "PHP");
  assert.equal(moneyCalendarEmpty(totals), true);
  assert.equal(MONEY_CALENDAR.empty, "No money moved this month.");
  const cells = buildCalendarGrid(DEC, [], "PHP");
  assert.equal(cells.every((cell) => !cell.isMarked), true);
});

test("against last month gives more, less, the same and the one spending move", async () => {
  const { calendarComparison, moneyCalendarNothingToCompare } = await import("@/lib/money-calendar");
  const last = [
    { id: "in-old", kind: "in", day: "2026-11-04", currency: "PHP", cents: 9800000, clientName: "Ana Cruz", detail: "INV-0002" },
    { id: "out-old", kind: "out", day: "2026-11-09", currency: "PHP", cents: 1380000, clientName: null, detail: "Software" },
    { id: "out-old2", kind: "out", day: "2026-11-10", currency: "PHP", cents: 2000000, clientName: null, detail: "Hosting" },
  ];
  const now = [
    { id: "in-new", kind: "in", day: "2026-12-03", currency: "PHP", cents: 12000000, clientName: "Ana Cruz", detail: "INV-0007" },
    { id: "back-new", kind: "back", day: "2026-12-12", currency: "PHP", cents: 800000, clientName: "Ben Reyes", detail: "INV-0003" },
    { id: "out-new", kind: "out", day: "2026-12-15", currency: "PHP", cents: 1500000, clientName: null, detail: "Software" },
    { id: "out-new2", kind: "out", day: "2026-12-16", currency: "PHP", cents: 2000000, clientName: null, detail: "Hosting" },
  ];
  const [row] = calendarComparison(now, last, "PHP");
  assert.ok(row);
  assert.equal(row.lines[0], "You took in ₱120,000.00. Last month: ₱98,000.00. That is ₱22,000.00 more.");
  assert.ok(row.lines[1].includes("That is ₱8,000.00 more"));
  assert.ok(row.lines[2].includes("That is the same") === false);
  assert.ok(row.lines[2].includes("less") || row.lines[2].includes("more"));
  assert.equal(row.spendingLine, "Software went up ₱1,200.00.");
  assert.equal(moneyCalendarNothingToCompare([], []), true);
  assert.equal(moneyCalendarNothingToCompare(now, []), false);

  const steady = calendarComparison(
    [{ id: "o1", kind: "out", day: "2026-12-01", currency: "PHP", cents: 50000, clientName: null, detail: "Software" }],
    [{ id: "o2", kind: "out", day: "2026-11-01", currency: "PHP", cents: 50000, clientName: null, detail: "Software" }],
    "PHP",
  );
  assert.equal(steady[0].spendingLine, "Spending stayed about the same.");
  assert.ok(steady[0].lines[0].includes("the same"));

  const noSpend = calendarComparison(
    [{ id: "i1", kind: "in", day: "2026-12-01", currency: "PHP", cents: 50000, clientName: null, detail: "INV-1" }],
    [{ id: "o3", kind: "out", day: "2026-11-01", currency: "PHP", cents: 30000, clientName: null, detail: "Hosting" }],
    "PHP",
  );
  assert.equal(noSpend[0].spendingLine, "No money went out this month. Last month: ₱300.00.");

  const two = calendarComparison(
    [
      { id: "a", kind: "in", day: "2026-12-01", currency: "PHP", cents: 100, clientName: null, detail: "INV-1" },
      { id: "b", kind: "in", day: "2026-12-02", currency: "USD", cents: 200, clientName: null, detail: "INV-2" },
    ],
    [],
    "PHP",
  );
  assert.equal(two.length, 2);
  assert.equal(two[0].currency, "PHP");
  assert.equal(two[1].currency, "USD");
  assert.equal(MONEY_CALENDAR.compare.empty, "Nothing to compare yet.");
});
