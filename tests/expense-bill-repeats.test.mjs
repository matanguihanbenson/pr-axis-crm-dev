import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BILL_REPEAT,
  billRepeatAnchor,
  billRepeatNextDate,
  expenseRepeatDayWords,
} from "@/lib/expenses";

test("the copy uses the words the owner asked for", () => {
  assert.equal(BILL_REPEAT.title, "Bills that repeat");
  assert.equal(BILL_REPEAT.control, "Repeat this bill");
  assert.equal(BILL_REPEAT.monthly, "Every month");
  assert.equal(BILL_REPEAT.quarterly, "Every 3 months");
  assert.equal(BILL_REPEAT.yearly, "Every year");
  assert.equal(BILL_REPEAT.nextOn("5 January"), "next on 5 January");
  assert.equal(BILL_REPEAT.paused, "Paused");
  assert.equal(BILL_REPEAT.resume, "Resume");
  assert.equal(BILL_REPEAT.stop, "Stop repeating");
  assert.equal(BILL_REPEAT.empty, "Nothing repeats yet.");
  assert.equal(BILL_REPEAT.note, "The next bill is added a week before it is due.");
  assert.equal(expenseRepeatDayWords("2027-01-05"), "5 January");
});

test("the next bill is the first period with no bill yet, even when it is placed early", () => {
  // Rent on 5 November, every month. January's bill is already placed early.
  assert.equal(
    billRepeatNextDate("2026-11-05", "monthly", 0, [
      "2026-12-05",
      "2027-01-05",
    ]),
    "2027-02-05",
  );
  assert.equal(billRepeatNextDate("2026-11-05", "monthly", 0, []), "2026-12-05");
  assert.equal(billRepeatNextDate("2026-11-05", "quarterly", 0, ["2027-02-05"]), "2027-05-05");
  assert.equal(billRepeatNextDate("2026-11-05", "yearly", 1, []), "2028-11-05");
  assert.equal(billRepeatNextDate("2026-11-05", "none", 0, []), null);
});

test("the day chosen is kept inside the month it falls in", () => {
  assert.equal(billRepeatAnchor("2026-12-28", 5), "2026-12-05");
  assert.equal(billRepeatAnchor("2026-02-10", 31), "2026-02-28");
  assert.equal(billRepeatAnchor("2026-01-10", 0), "2026-01-01");
});

test("the job adds a week early, waits to be paid, and skips paused bills", () => {
  const sql = readFileSync("supabase/migrations/20261228290000_expense_bill_repeats.sql", "utf8");
  assert.match(sql, /exit when v_period > v_day \+ 7;/);
  assert.match(sql, /and repeat_paused_at is null/);
  assert.match(sql, /v_origin\.tenant_id, v_period, null, v_origin\.paid_to/);
  assert.match(sql, /repeat_stopped_at is null/);
  assert.doesNotMatch(sql, /insert into public\.expenses[\s\S]*?repeat_monthly/);
});
