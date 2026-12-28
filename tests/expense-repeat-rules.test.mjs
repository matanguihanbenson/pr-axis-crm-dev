import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const {
  EXPENSE_REPEAT,
  EXPENSE_REPEAT_MONTHS,
  expenseRepeatDayWords,
  expenseRepeatLine,
  expenseRepeatNextDate,
  expenseRepeatNextDue,
  expenseRepeatLabel,
  repeatPeriod,
} = await import("@/lib/expenses");

test("a monthly repeat keeps its day, and a short month uses its last day", () => {
  assert.equal(repeatPeriod("2026-01-31", 1), "2026-02-28", "31 January, then 28 February");
  assert.equal(repeatPeriod("2026-01-31", 2), "2026-03-31", "the day comes back after a short month");
  assert.equal(repeatPeriod("2026-01-15", 1), "2026-02-15");
  assert.equal(repeatPeriod("2026-04-30", 1), "2026-05-30");
  assert.equal(repeatPeriod("2026-03-31", 1), "2026-04-30", "April has 30 days");
  assert.equal(EXPENSE_REPEAT_MONTHS.monthly, 1);
});

test("a leap year and a yearly repeat keep the right day", () => {
  assert.equal(repeatPeriod("2024-01-31", 1), "2024-02-29", "2024 is a leap year");
  assert.equal(repeatPeriod("2024-02-29", 12), "2025-02-28", "29 February falls back to 28 February");
  assert.equal(repeatPeriod("2024-02-29", 48), "2028-02-29", "the leap day returns in the next leap year");
  assert.equal(EXPENSE_REPEAT_MONTHS.yearly, 12);
  assert.equal(expenseRepeatNextDate("2026-01-15", "yearly", 0), "2027-01-15", "a yearly repeat keeps month and day");
  assert.equal(expenseRepeatNextDate("2026-01-31", "monthly", 0), "2026-02-28");
  assert.equal(expenseRepeatNextDate("2026-01-15", "none", 0), null);

  assert.deepEqual(expenseRepeatNextDue("2026-01-31", "monthly", 0, "2026-03-01"), {
    date: "2026-03-31",
    index: 1,
  });
  assert.deepEqual(expenseRepeatNextDue("2024-02-29", "yearly", 0, "2026-12-28"), {
    date: "2027-02-28",
    index: 2,
  });
});

test("the quiet line reads the brief words", () => {
  assert.equal(
    expenseRepeatLine("monthly", "2027-01-15", false),
    "Repeats every month. Next one on 15 January.",
  );
  assert.equal(expenseRepeatLine("yearly", "2027-01-15", false), "Repeats every year. Next one on 15 January.");
  assert.equal(expenseRepeatLine("monthly", null, true), "Repeats stopped");
  assert.equal(EXPENSE_REPEAT.stopped, "Repeats stopped");
  assert.equal(expenseRepeatLabel("monthly"), "Every month");
  assert.equal(EXPENSE_REPEAT.label, "Repeat");
  assert.equal(expenseRepeatDayWords("2026-01-15"), "15 January");
});

test("the daily copy carries the fields and is marked as a copy", () => {
  const sql = readFileSync("supabase/migrations/20261223170000_expense_repeats.sql", "utf8");
  for (const field of ["paid_to", "amount_cents", "currency", "category", "note", "repeat_source_id"]) {
    assert.ok(sql.includes(field), field);
  }
  assert.equal(sql.includes("receipt_key"), false, "the receipt is not copied");
  assert.ok(sql.includes("expense_repeat_runs"), "one run row keeps the copy from doubling");
  assert.ok(sql.includes("on conflict (expense_id, period_date) do nothing"));

  const panel = readFileSync("components/client/expenses/ExpensesPanel.tsx", "utf8");
  assert.ok(panel.includes("EXPENSE_REPEAT.fromRepeat"), "a copy is marked in the list");
  assert.ok(panel.includes("expense.repeatSourceId"));

  const cron = readFileSync("app/api/cron/invoice-reminders/route.ts", "utf8");
  assert.ok(
    cron.includes('rpc("generate_due_expense_repeats"'),
    "the daily route already makes the due copies",
  );
});

test("Stop repeating asks first and leaves the expense in place", () => {
  const panel = readFileSync("components/client/expenses/ExpensesPanel.tsx", "utf8");
  assert.ok(panel.includes("EXPENSE_REPEAT.stop"));
  assert.ok(panel.includes("EXPENSE_REPEAT.stopTitle"));
  assert.ok(panel.includes("ConfirmDialog"));
  assert.ok(panel.includes("setStopTarget(expense)"), "the stop press opens a confirm");
  assert.ok(panel.includes("EXPENSE_REPEAT.stoppedToast"));

  const actions = readFileSync("app/(client)/expenses/actions.ts", "utf8");
  assert.ok(actions.includes("export async function setExpenseRepeatStateAction("));
  assert.ok(actions.includes("repeat_stopped_at") || actions.includes("repeatStoppedAt"));
  assert.equal(actions.includes("deleteExpenseAction(expense.id)"), false);
});

test("a stopped repeat keeps its row and its words, and a restart skips the missed days", () => {
  const actions = readFileSync("app/(client)/expenses/actions.ts", "utf8");
  assert.ok(actions.includes("expenseRepeatNextDue(anchor, expense.repeatRule, expense.repeatIndex, today)"));
  assert.ok(actions.includes('"expense.repeat_stopped"'));
  assert.ok(actions.includes('"expense.repeat_started"'));
});
