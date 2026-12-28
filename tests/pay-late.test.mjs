import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  PAY_LATE,
  buildPayLate,
  payLateDays,
  payLateWord,
} from "@/lib/pay-late";

function pay(clientId, name, dueDate, paidOn) {
  return { contactId: clientId, clientName: name, dueDate, paidOn };
}

test("days are counted from the due day, and an early payment is zero", () => {
  assert.equal(payLateDays("2026-11-13", "2026-11-10"), 3);
  assert.equal(payLateDays("2026-11-10", "2026-11-10"), 0);
  assert.equal(payLateDays("2026-11-08", "2026-11-10"), 0, "paid early is on time");
  assert.equal(payLateDays("not a day", "2026-11-10"), null);
});

test("only three words come from the average", () => {
  assert.equal(payLateWord(0), "On time");
  assert.equal(payLateWord(3), "A little late");
  assert.equal(payLateWord(7), "A little late");
  assert.equal(payLateWord(8), "Late");
  assert.equal(payLateWord(42), "Late");
});

test("one row per client, slowest first, with counts and the average", () => {
  const result = buildPayLate([
    // Ana: paid 3 days late twice, once on time -> average 2.
    pay("ana", "Ana Cruz", "2026-11-01", "2026-11-04"),
    pay("ana", "Ana Cruz", "2026-12-01", "2026-12-04"),
    pay("ana", "Ana Cruz", "2026-10-01", "2026-10-01"),
    // Ben: 42 days late on one invoice.
    pay("ben", "Ben Reyes", "2026-09-01", "2026-10-13"),
  ]);
  assert.equal(result.empty, false);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].name, "Ben Reyes", "the slowest is on top");
  assert.equal(result.rows[0].averageDays, 42);
  assert.equal(result.rows[0].lateCount, 1);
  assert.equal(result.rows[0].word, "Late");
  assert.equal(result.rows[0].thinWord, "Only one invoice.", "one invoice does not overstate it");
  assert.equal(result.rows[1].name, "Ana Cruz");
  assert.equal(result.rows[1].paidCount, 3);
  assert.equal(result.rows[1].lateCount, 2);
  assert.equal(result.rows[1].averageDays, 2);
  assert.equal(result.rows[1].word, "A little late");
  assert.equal(result.rows[1].thinWord, null, "three invoices need no warning");
});

test("two invoices get their own plain warning", () => {
  const result = buildPayLate([
    pay("cara", "Cara Lim", "2026-11-01", "2026-11-01"),
    pay("cara", "Cara Lim", "2026-12-01", "2026-11-28"),
  ]);
  assert.equal(result.rows[0].thinWord, "Only two invoices.");
  assert.equal(result.rows[0].word, "On time");
});

test("the table stops at ten rows and says how many more", () => {
  const payments = Array.from({ length: 13 }, (_, index) =>
    pay(`c-${index}`, `Client ${index}`, "2026-11-01", "2026-11-05"),
  );
  const result = buildPayLate(payments);
  assert.equal(result.rows.length, 10);
  assert.equal(result.more, 3);
  assert.equal(PAY_LATE.more(3), "And 3 more clients.");
  assert.equal(PAY_LATE.more(1), "And 1 more client.");
});

test("no paid invoice leaves the table empty and says so", () => {
  const result = buildPayLate([]);
  assert.equal(result.empty, true);
  assert.equal(PAY_LATE.empty, "No invoices paid in this range.");
  assert.equal(PAY_LATE.note, "From invoices paid in this range.");
});
