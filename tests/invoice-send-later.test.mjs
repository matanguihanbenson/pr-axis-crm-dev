import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const {
  INVOICE_SCHEDULE,
  parseScheduleTime,
  scheduleDayOk,
  scheduledSendIso,
  scheduledSendLate,
  scheduledSendLine,
  scheduledSendWords,
} = await import("@/lib/invoice-schedule");

const TZ = "Asia/Manila";
const NOW = new Date("2026-12-28T09:00:00.000Z"); // 5:00 PM in Manila

test("the day and the time are read in the business zone", () => {
  assert.equal(parseScheduleTime("08:00"), "08:00");
  assert.equal(parseScheduleTime("8:00"), null);
  assert.equal(parseScheduleTime("25:00"), null);
  assert.equal(parseScheduleTime(null), null);

  assert.equal(scheduleDayOk("2026-12-29", "2026-12-28"), true);
  assert.equal(scheduleDayOk("2026-12-28", "2026-12-28"), true);
  assert.equal(scheduleDayOk("2026-12-27", "2026-12-28"), false, "a past day is refused");
  assert.equal(scheduleDayOk("not-a-day", "2026-12-28"), false);

  assert.equal(
    scheduledSendIso("2026-12-29", "08:00", TZ),
    "2026-12-29T00:00:00.000Z",
    "8:00 AM in Manila is midnight UTC",
  );
});

test("the line reads like Sends tomorrow at 8:00 AM", () => {
  const tomorrow = scheduledSendIso("2026-12-29", "08:00", TZ);
  assert.equal(scheduledSendWords(tomorrow, NOW, TZ), "Tomorrow at 8:00 AM");
  assert.equal(scheduledSendLine(tomorrow, NOW, TZ), "Sends tomorrow at 8:00 AM");

  const laterToday = scheduledSendIso("2026-12-28", "20:00", TZ);
  assert.equal(scheduledSendLine(laterToday, NOW, TZ), "Sends today at 8:00 PM");

  assert.equal(scheduledSendWords("nonsense", NOW, TZ), "");
});

test("a send time that has gone by is late", () => {
  assert.equal(scheduledSendLate(scheduledSendIso("2026-12-28", "08:00", TZ), NOW), true);
  assert.equal(scheduledSendLate(scheduledSendIso("2026-12-29", "08:00", TZ), NOW), false);
  assert.equal(scheduledSendLate(null, NOW), false);
  assert.equal(INVOICE_SCHEDULE.late, "This send is late. It goes out on the next try.");
  assert.equal(INVOICE_SCHEDULE.cancel, "Cancel the send");
  assert.equal(INVOICE_SCHEDULE.press, "Schedule the send");
});

test("the send later keeps the draft, the send path and the history rows", () => {
  const actions = readFileSync("app/(client)/invoices/actions.ts", "utf8");
  assert.ok(actions.includes("export async function scheduleInvoiceSendAction("));
  assert.ok(actions.includes("export async function cancelScheduledInvoiceSendAction("));
  assert.ok(actions.includes("writeScheduledSend(admin, tenantId, invoiceId, atIso)"));
  assert.ok(actions.includes("clearScheduledSend(admin, tenantId, invoiceId)"));
  assert.ok(actions.includes('"invoice.send_scheduled"'));
  assert.ok(actions.includes('"invoice.send_cancelled"'));

  const runner = readFileSync("lib/invoice-scheduled-send.ts", "utf8");
  assert.ok(runner.includes("sendInvoiceToCustomer(admin"), "the same send path, not a fork");
  assert.equal(runner.includes("sendInvoiceMail("), false, "no second mail build");
  assert.equal(runner.includes("invoiceMailBody("), false, "no second mail template");
  assert.ok(runner.includes("clearScheduledSend(admin, row.tenantId, row.invoiceId)"));
  assert.ok(
    runner.includes("writeScheduledSendError(admin, row.tenantId, row.invoiceId, result.message)"),
    "a refusal keeps the time and says why",
  );
  assert.equal(
    (runner.match(/await clearScheduledSend\(/g) ?? []).length,
    1,
    "the time is cleared only after a sent invoice",
  );
});

test("the daily mail cron runs the due sends, and the list and card show the line", () => {
  const cron = readFileSync("app/api/cron/invoice-reminders/route.ts", "utf8");
  assert.ok(cron.includes("runScheduledInvoiceSends(admin, { from })"));
  assert.ok(cron.includes("scheduled,"));

  const list = readFileSync("app/(client)/invoices/page.tsx", "utf8");
  assert.ok(list.includes("scheduledSendLine(invoice.scheduledSendAt, new Date(), timeZone)"));
  assert.ok(list.includes("scheduledSendLate(invoice.scheduledSendAt ?? null, new Date())"));

  const card = readFileSync("components/client/invoices/InvoiceStateButtons.tsx", "utf8");
  assert.ok(card.includes("scheduleInvoiceSendAction(invoiceId, day, time)"));
  assert.ok(card.includes("cancelScheduledInvoiceSendAction(invoiceId)"));
  assert.ok(card.includes('type="date"'));
  assert.ok(card.includes('type="time"'));
  assert.ok(card.includes("min-h-11"));

  const migration = readFileSync("supabase/migrations/20261228220000_invoice_scheduled_send.sql", "utf8");
  assert.ok(migration.includes("add column if not exists scheduled_send_at timestamptz"));
});
