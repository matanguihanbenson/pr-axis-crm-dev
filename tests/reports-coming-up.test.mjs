import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  COMING_UP,
  buildComingUp,
  COMING_UP_PAGE_HREF,
  comingUpAmounts,
  comingUpLine,
  comingUpPageRows,
  dueInvoiceItems,
  repeatItems,
  unpaidBillItems,
} from "@/lib/reports-coming-up";
import { isUnpaidBill, unpaidBillLateWords, unpaidBillLine } from "@/lib/unpaid-bills";

const today = "2026-12-29";
const by = "2027-01-28";

function item(name, cents, day, daysLate = 0) {
  return { name, cents, day, daysLate };
}

test("the two sides add up and the sentence reads the difference", () => {
  const { facts, sentence } = buildComingUp({
    in: [item("Ana Studio", 4800000, "2027-01-04")],
    out: [item("Hosting", 620000, "2027-01-02")],
    by,
    currency: "PHP",
  });
  assert.equal(facts.in.cents, 4800000);
  assert.equal(facts.out.cents, 620000);
  assert.equal(sentence, "You should have ₱41,800.00 more to spend by 28 January.");
  assert.equal(facts.empty, false);
  assert.equal(facts.leftOut, null);
});

test("more out than in reads as short", () => {
  const { sentence } = buildComingUp({
    in: [item("Ana Studio", 100000, "2027-01-04")],
    out: [item("Hosting", 500000, "2027-01-02")],
    by,
    currency: "PHP",
  });
  assert.equal(sentence, "You may be ₱4,000.00 short by 28 January.");
});

test("equal sides read as balance", () => {
  const { sentence } = buildComingUp({
    in: [item("Ana Studio", 500000, "2027-01-04")],
    out: [item("Hosting", 500000, "2027-01-02")],
    by,
    currency: "PHP",
  });
  assert.equal(sentence, "Money in and money out should balance by 28 January.");
});

test("an empty window says nothing is coming up", () => {
  const { facts, sentence, rows } = buildComingUp({ in: [], out: [], by, currency: "PHP" });
  assert.equal(facts.empty, true);
  assert.equal(sentence, "Money in and money out should balance by 28 January.");
  assert.deepEqual(rows, []);
  const amounts = comingUpAmounts(facts, "PHP");
  assert.equal(amounts.in, COMING_UP.nothingIn);
  assert.equal(amounts.out, COMING_UP.nothingOut);
});

test("one empty side says its own words while the other keeps its amount", () => {
  const { facts } = buildComingUp({
    in: [item("Ana Studio", 1200000, "2027-01-04")],
    out: [],
    by,
    currency: "PHP",
  });
  const amounts = comingUpAmounts(facts, "PHP");
  assert.equal(amounts.in, "₱12,000.00");
  assert.equal(amounts.out, COMING_UP.nothingOut);
});

test("the list names the thing, the amount and the day, at most four rows", () => {
  const { rows } = buildComingUp({
    in: [item("Zoe", 100, "2027-01-09"), item("Ana Studio", 1200000, "2027-01-04")],
    out: [item("Hosting", 620000, "2027-01-02"), item("Office", 500, "2027-01-06")],
    by,
    currency: "PHP",
  });
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[0], {
    name: "Hosting",
    amount: "₱6,200.00",
    day: "2 January",
    late: null,
  });
  assert.deepEqual(rows[1], {
    name: "Ana Studio",
    amount: "₱12,000.00",
    day: "4 January",
    late: null,
  });
});

test("a late line carries its late days and uses dots, never a dash", () => {
  assert.equal(
    comingUpLine(item("Ana Studio", 1200000, "2027-01-04", 3), "PHP"),
    "Ana Studio · ₱12,000.00 · 4 January · 3 days late",
  );
  assert.equal(
    comingUpLine(item("Ana Studio", 1200000, "2027-01-04", 1), "PHP"),
    "Ana Studio · ₱12,000.00 · 4 January · 1 day late",
  );
  assert.doesNotMatch(comingUpLine(item("Ana Studio", 1, "2027-01-04"), "PHP"), /—/);
});

test("a bill in another currency is named as left out", () => {
  const { facts } = buildComingUp({
    in: [],
    out: [item("Hosting", 100, "2027-01-02")],
    by,
    currency: "PHP",
    foreignBills: 1,
  });
  assert.equal(facts.leftOut, "Bills in another currency are not counted yet.");
});

test("one repeat counts once in a window", () => {
  const repeats = [
    { id: "r1", name: "Ana Studio", cents: 1200000, currency: "PHP", nextDate: "2027-01-04" },
    { id: "r1", name: "Ana Studio", cents: 1200000, currency: "PHP", nextDate: "2027-01-18" },
    { id: "r2", name: "Ben", cents: 300000, currency: "PHP", nextDate: "2027-01-20" },
  ];
  const items = repeatItems(repeats, { today, by, currency: "PHP" });
  assert.equal(items.length, 2);
  assert.equal(items.reduce((sum, entry) => sum + entry.cents, 0), 1500000);
  assert.equal(items[0].day, "2027-01-04");
});

test("a repeat outside the window or in another currency is left out", () => {
  const items = repeatItems(
    [
      { id: "r1", name: "A", cents: 100, currency: "PHP", nextDate: "2027-02-01" },
      { id: "r2", name: "B", cents: 100, currency: "USD", nextDate: "2027-01-04" },
    ],
    { today, by, currency: "PHP" },
  );
  assert.deepEqual(items, []);
});

test("a late invoice never enters expected in", () => {
  const invoices = [
    { name: "Late", cents: 1200000, dueDate: "2026-12-20", currency: "PHP" },
    { name: "Today", cents: 500000, dueDate: today, currency: "PHP" },
    { name: "Soon", cents: 800000, dueDate: "2027-01-10", currency: "PHP" },
    { name: "Past window", cents: 100, dueDate: "2027-02-10", currency: "PHP" },
    { name: "Paid off", cents: 0, dueDate: "2027-01-05", currency: "PHP" },
  ];
  const items = dueInvoiceItems(invoices, { today, by, currency: "PHP" });
  assert.deepEqual(
    items.map((entry) => entry.name),
    ["Today", "Soon"],
  );
  assert.equal(items.reduce((sum, entry) => sum + entry.cents, 0), 1300000);
});

test("a bill with no paid day has not been paid yet", () => {
  assert.equal(isUnpaidBill({ paidOn: null }), true);
  assert.equal(isUnpaidBill({ paidOn: today }), false);
});

test("a bill line reads its name, amount and day", () => {
  assert.equal(
    unpaidBillLine({ name: "Rent", cents: 1500000, currency: "PHP", day: "2027-01-01" }, "PHP"),
    "Rent · ₱15,000.00 · 1 January",
  );
});

test("a bill past its day keeps its day and says how late it is", () => {
  assert.equal(
    unpaidBillLine({ name: "Rent", cents: 1500000, currency: "PHP", day: "2027-01-25" }, "PHP", "2027-01-28"),
    "Rent · ₱15,000.00 · 25 January · 3 days late",
  );
  assert.equal(
    unpaidBillLine({ name: "Rent", cents: 1500000, currency: "PHP", day: "2027-01-27" }, "PHP", "2027-01-28"),
    "Rent · ₱15,000.00 · 27 January · 1 day late",
  );
  assert.equal(unpaidBillLateWords("2027-01-28", "2027-01-28"), null);
  assert.equal(
    unpaidBillLine({ name: "Rent", cents: 1500000, currency: "PHP", day: "2027-02-01" }, "PHP", "2027-01-28"),
    "Rent · ₱15,000.00 · 1 February",
  );
});

test("a past unpaid bill stays out of going out", () => {
  const items = unpaidBillItems(
    [{ id: "b1", name: "Late rent", cents: 1500000, currency: "PHP", day: "2026-12-20" }],
    { today, by, currency: "PHP" },
  );
  assert.deepEqual(items, []);
});

test("one unpaid bill counts once, inside the window only", () => {
  const bills = [
    { id: "b1", name: "Rent", cents: 1500000, currency: "PHP", day: "2027-01-01" },
    { id: "b1", name: "Rent", cents: 1500000, currency: "PHP", day: "2027-01-01" },
    { id: "b2", name: "Old", cents: 100, currency: "PHP", day: today },
    { id: "b3", name: "Far", cents: 100, currency: "PHP", day: "2027-03-01" },
    { id: "b4", name: "Other", cents: 100, currency: "USD", day: "2027-01-02" },
  ];
  const items = unpaidBillItems(bills, { today, by, currency: "PHP" });
  assert.equal(items.length, 1);
  assert.deepEqual(items[0], { name: "Rent", cents: 1500000, day: "2027-01-01", daysLate: 0 });
});

test("a bill that is also a monthly repeat counts once across both reads", () => {
  const seen = new Set();
  const bills = unpaidBillItems(
    [{ id: "x1", name: "Hosting", cents: 50000, currency: "PHP", day: "2027-01-02" }],
    { today, by, currency: "PHP", seen },
  );
  const repeats = repeatItems(
    [{ id: "x1", name: "Hosting", cents: 50000, currency: "PHP", nextDate: "2027-01-02" }],
    { today, by, currency: "PHP", seen },
  );
  assert.equal(bills.length, 1);
  assert.equal(repeats.length, 0);
  assert.equal(bills[0].cents + repeats.length, 50000);
});

test("the page lists both sides on one list, day first, and names each side", () => {
  const { facts } = buildComingUp({
    in: [item("Ana Studio", 1200000, "2027-01-04"), item("Zoe", 100, "2027-01-09")],
    out: [item("Hosting", 150000, "2027-01-19")],
    by,
    currency: "PHP",
  });
  const rows = comingUpPageRows(facts, "PHP");
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], {
    name: "Ana Studio",
    amount: "₱12,000.00",
    day: "4 January",
    late: null,
    side: "expected in",
  });
  assert.deepEqual(rows[2], {
    name: "Hosting",
    amount: "₱1,500.00",
    day: "19 January",
    late: null,
    side: "going out",
  });
  assert.equal(COMING_UP_PAGE_HREF, "/coming-up");
});

test("the page keeps both totals at zero when the window is empty", () => {
  const { facts } = buildComingUp({ in: [], out: [], by, currency: "PHP" });
  assert.deepEqual(comingUpPageRows(facts, "PHP"), []);
  assert.equal(facts.in.cents, 0);
  assert.equal(facts.out.cents, 0);
  assert.equal(facts.empty, true);
});
