import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  RECURRING,
  recurringSummary,
  repeatPeriodWords,
  repeatWillSend,
} from "@/lib/recurring";

function repeat(overrides = {}) {
  return {
    id: "r-1",
    currency: "PHP",
    frequency: "monthly",
    intervalWeeks: 1,
    state: "active",
    mode: "send",
    copiesMade: 2,
    endsAfter: null,
    contactId: "c-1",
    companyId: null,
    totalCents: 1200000,
    ...overrides,
  };
}

test("only monthly repeats that send themselves count as money every month", () => {
  const repeats = [
    repeat({ id: "a", totalCents: 1200000 }),
    repeat({ id: "b", totalCents: 1200000 }),
    repeat({ id: "c", totalCents: 1200000 }),
    repeat({ id: "d", totalCents: 1200000 }),
    repeat({ id: "quarterly", frequency: "quarterly", totalCents: 5000000 }),
    repeat({ id: "paused", state: "paused", totalCents: 900000 }),
    repeat({ id: "draft", mode: "draft", totalCents: 900000 }),
    repeat({ id: "ended", endsAfter: 2, copiesMade: 2, totalCents: 900000 }),
    repeat({ id: "archived", contactId: "c-gone", totalCents: 900000 }),
  ];
  const summary = recurringSummary(repeats, new Set(["c-gone"]));
  assert.equal(summary.lines.length, 1);
  assert.equal(summary.lines[0].amountCents, 4800000);
  assert.equal(summary.lines[0].count, 4, "four invoices counted");
  assert.equal(summary.lines[0].amountWords, "₱48,000.00");
  assert.equal(summary.lines[0].countWords, "From 4 invoices.");
});

test("two currencies stay two lines and are never added", () => {
  const summary = recurringSummary(
    [
      repeat({ id: "a", totalCents: 1200000 }),
      repeat({ id: "b", currency: "USD", totalCents: 30000, contactId: "c-2" }),
    ],
    new Set(),
  );
  assert.equal(summary.lines.length, 2);
  assert.equal(summary.lines[0].currency, "PHP");
  assert.equal(summary.lines[1].amountWords, "$300.00");
});

test("a repeat that sends itself is the one rule for the count", () => {
  assert.equal(repeatWillSend(repeat(), new Set()), true);
  assert.equal(repeatWillSend(repeat({ state: "paused" }), new Set()), false);
  assert.equal(repeatWillSend(repeat({ mode: "draft" }), new Set()), false);
  assert.equal(repeatWillSend(repeat({ endsAfter: 3, copiesMade: 3 }), new Set()), false);
  assert.equal(repeatWillSend(repeat(), new Set(["c-1"])), false, "an archived client is not billed");
});

test("a longer period keeps its plain word and stays out of the line", () => {
  assert.equal(repeatPeriodWords(repeat({ frequency: "quarterly" }), false), "Every 3 months");
  assert.equal(repeatPeriodWords(repeat({ frequency: "weeks", intervalWeeks: 2 }), false), "Every 2 weeks");
  assert.equal(repeatPeriodWords(repeat({ state: "paused" }), false), "Every month · Paused");
  assert.equal(repeatPeriodWords(repeat(), true), "Every month · Client archived");
});

test("an empty list says so in plain words", () => {
  const summary = recurringSummary([], new Set());
  assert.equal(summary.lines.length, 0);
  assert.equal(summary.empty, "From 0 invoices.");
  assert.equal(RECURRING.empty, "No invoice repeats yet.");
});
