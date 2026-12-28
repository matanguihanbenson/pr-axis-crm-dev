import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  COMING_UP,
  buildComingUp,
  comingUpAmounts,
  comingUpLine,
} from "@/lib/reports-coming-up";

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
  assert.equal(facts.by, by);
  assert.equal(facts.empty, false);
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

test("an empty window says nothing is coming up", () => {
  const { facts, sentence, lines } = buildComingUp({ in: [], out: [], by, currency: "PHP" });
  assert.equal(facts.empty, true);
  assert.equal(sentence, "Money in should match money out by 28 January.");
  assert.deepEqual(lines, []);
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

test("the list names the thing, the amount and the day, at most four lines", () => {
  const { lines } = buildComingUp({
    in: [
      item("Zoe", 100, "2027-01-09"),
      item("Ana Studio", 1200000, "2027-01-04"),
    ],
    out: [item("Hosting", 620000, "2027-01-02"), item("Office", 500, "2027-01-06")],
    by,
    currency: "PHP",
  });
  assert.equal(lines.length, 4);
  assert.equal(lines[0], "Hosting — ₱6,200.00 · 2 January");
  assert.equal(lines[1], "Ana Studio — ₱12,000.00 · 4 January");
});

test("a late line carries its late days", () => {
  assert.equal(
    comingUpLine(item("Ana Studio", 1200000, "2027-01-04", 3), "PHP"),
    "Ana Studio — ₱12,000.00 · 4 January · 3 days late",
  );
  assert.equal(
    comingUpLine(item("Ana Studio", 1200000, "2027-01-04", 1), "PHP"),
    "Ana Studio — ₱12,000.00 · 4 January · 1 day late",
  );
});

test("the line works in another business currency", () => {
  const { facts, sentence } = buildComingUp({
    in: [item("Ana Studio", 1200000, "2027-01-04")],
    out: [],
    by: today,
    currency: "USD",
  });
  assert.equal(comingUpLine(item("Ana Studio", 1200000, "2027-01-04"), "USD"), "Ana Studio — $12,000.00 · 4 January");
  assert.equal(facts.in.cents, 1200000);
  assert.match(sentence, /^You should have \$12,000\.00 more to spend by 29 December\.$/);
});
