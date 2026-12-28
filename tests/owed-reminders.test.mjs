import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  OWED_REMINDER,
  bandOldestInvoice,
  owedBandTargets,
  remindedToday,
  reminderAgeWords,
} from "@/lib/owed-reminders";

const invoice = (invoiceId, band, dueDate) => ({ invoiceId, band, dueDate });

test("the reminder line names today, one day and many days", () => {
  assert.equal(reminderAgeWords(null, "2026-12-29"), null);
  assert.equal(reminderAgeWords("2026-12-29", "2026-12-29"), "Reminded today");
  assert.equal(reminderAgeWords("2026-12-28", "2026-12-29"), "Reminded 1 day ago");
  assert.equal(reminderAgeWords("2026-12-26", "2026-12-29"), "Reminded 3 days ago");
  assert.equal(
    reminderAgeWords("2026-12-30", "2026-12-29"),
    OWED_REMINDER.remindedToday,
    "a later day never prints a future line",
  );
});

test("an invoice reminded today disables the action", () => {
  assert.equal(remindedToday("2026-12-29", "2026-12-29"), true);
  assert.equal(remindedToday("2026-12-28", "2026-12-29"), false);
  assert.equal(remindedToday(null, "2026-12-29"), false);
});

test("a band row reminds its oldest due invoice, never a bulk send", () => {
  const invoices = [
    invoice("b", "late_1_30", "2026-12-10"),
    invoice("a", "late_1_30", "2026-12-03"),
    invoice("c", "late_over_60", "2026-09-01"),
  ];
  assert.equal(bandOldestInvoice("late_1_30", invoices), "a");
  assert.equal(bandOldestInvoice("late_over_60", invoices), "c");
  assert.equal(bandOldestInvoice("late_31_60", invoices), null);
});

test("a band gets no action when its invoices have no email", () => {
  const invoices = [
    invoice("a", "late_1_30", "2026-12-03"),
    invoice("b", "late_31_60", "2026-11-01"),
  ];
  const targets = owedBandTargets(invoices, {
    a: { invoiceId: "a", lastReminderDay: null, hasEmail: true },
    b: { invoiceId: "b", lastReminderDay: "2026-12-20", hasEmail: false },
  });
  assert.deepEqual(targets, { late_1_30: "a" });

  const none = owedBandTargets(invoices, {
    a: { invoiceId: "a", lastReminderDay: null, hasEmail: false },
    b: { invoiceId: "b", lastReminderDay: null, hasEmail: false },
  });
  assert.deepEqual(none, {});
});
