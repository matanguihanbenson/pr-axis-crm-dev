import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const { resetRefundRuleProbe } = await import("@/lib/db/payment-refunds");
const {
  attachRefundMarks,
  markPaymentRefunded,
  refundInstant,
  refundsOff,
  undoPaymentRefund,
} = await import("@/lib/db/customer-payment-refunds");

/** A small stand-in for the payment requests the refund writes make. */
function fakeClient(options = {}) {
  const { column = true, updatedRows = [{ id: "p1", invoice_id: "inv1" }] } = options;
  const calls = [];
  function execute(call) {
    if (call.update) {
      return { data: call.update.refunded_at === null || updatedRows.length > 0 ? updatedRows : [], error: null };
    }
    if (call.select === "refunded_at") {
      return column ? { data: [], error: null } : { data: null, error: { code: "42703" } };
    }
    return { data: [], error: null };
  }
  const client = {
    from(table) {
      const call = { table, filters: [], update: null, select: null };
      calls.push(call);
      const builder = {
        select(columns) {
          call.select = columns;
          return builder;
        },
        update(patch) {
          call.update = patch;
          return builder;
        },
        eq(columnName, value) {
          call.filters.push([columnName, value]);
          return builder;
        },
        is(columnName, value) {
          call.filters.push([columnName, value]);
          return builder;
        },
        not(columnName, _op, value) {
          call.filters.push([columnName, value]);
          return builder;
        },
        in(columnName, values) {
          call.filters.push([columnName, values]);
          return builder;
        },
        limit() {
          return builder;
        },
        returns() {
          return Promise.resolve(execute(call));
        },
        maybeSingle() {
          return Promise.resolve(execute(call));
        },
        then(resolve, reject) {
          Promise.resolve(execute(call)).then(resolve, reject);
        },
      };
      return builder;
    },
  };
  return { client, calls };
}

test("a refund and its undo stay inside one business", async () => {
  resetRefundRuleProbe();
  const mark = fakeClient();
  await markPaymentRefunded(mark.client, "tenant-a", "p1", {
    day: "2026-12-20",
    reason: null,
    userId: "user-1",
  });
  const update = mark.calls.find((call) => call.update);
  assert.ok(update, "the refund writes one row");
  assert.deepEqual(
    update.filters.find(([column]) => column === "tenant_id"),
    ["tenant_id", "tenant-a"],
    "the write names the business",
  );
  assert.deepEqual(
    update.filters.find(([column]) => column === "id"),
    ["id", "p1"],
  );

  resetRefundRuleProbe();
  const undo = fakeClient();
  await undoPaymentRefund(undo.client, "tenant-b", "p1");
  const cleared = undo.calls.find((call) => call.update);
  assert.deepEqual(
    cleared.filters.find(([column]) => column === "tenant_id"),
    ["tenant_id", "tenant-b"],
  );
});

test("a refund marks the full amount once, and a second press changes nothing", async () => {
  resetRefundRuleProbe();
  const first = fakeClient();
  const marked = await markPaymentRefunded(first.client, "tenant-a", "p1", {
    day: "2026-12-20",
    reason: "Wrong card",
    userId: "user-1",
  });
  assert.equal(marked.ok, true);
  assert.equal(marked.data.changed, true);
  const write = first.calls.find((call) => call.update);
  assert.deepEqual(write.update, {
    refunded_at: refundInstant("2026-12-20"),
    refund_reason: "Wrong card",
    refunded_by: "user-1",
  });
  assert.deepEqual(
    write.filters.find(([column]) => column === "refunded_at"),
    ["refunded_at", null],
    "only a payment that is not refunded yet can be marked",
  );

  resetRefundRuleProbe();
  const second = fakeClient({ updatedRows: [] });
  const again = await markPaymentRefunded(second.client, "tenant-a", "p1", {
    day: "2026-12-21",
    reason: null,
    userId: "user-1",
  });
  assert.equal(again.ok, true);
  assert.equal(again.data.changed, false, "a refunded payment is not refunded twice");
});

test("undo clears the day, the reason and the user", async () => {
  resetRefundRuleProbe();
  const undo = fakeClient({ updatedRows: [{ id: "p1" }] });
  const result = await undoPaymentRefund(undo.client, "tenant-a", "p1");
  assert.equal(result.ok, true);
  assert.equal(result.data.changed, true);
  const write = undo.calls.find((call) => call.update);
  assert.deepEqual(write.update, {
    refunded_at: null,
    refund_reason: null,
    refunded_by: null,
  });
  assert.deepEqual(
    write.filters.find(([column]) => column === "refunded_at"),
    ["refunded_at", null],
  );
});

test("a database without the refund columns says refunds are off, and nothing is written", async () => {
  resetRefundRuleProbe();
  const { client, calls } = fakeClient({ column: false });
  assert.equal(await refundsOff(client), true);
  const marked = await markPaymentRefunded(client, "tenant-a", "p1", {
    day: "2026-12-20",
    reason: null,
    userId: "user-1",
  });
  assert.equal(marked.ok, false, "no write runs without the column");
  assert.equal(
    calls.some((call) => call.update),
    false,
  );
  const undone = await undoPaymentRefund(client, "tenant-a", "p1");
  assert.equal(undone.ok, false);
});

test("the list mark is read only when the column is there", async () => {
  resetRefundRuleProbe();
  const missing = fakeClient({ column: false });
  assert.equal((await attachRefundMarks(missing.client, "tenant-a", ["p1"])).size, 0);
  resetRefundRuleProbe();
  const ready = fakeClient();
  assert.equal((await attachRefundMarks(ready.client, "tenant-a", ["p1"])).size, 0);
  assert.equal(
    (await attachRefundMarks(ready.client, "tenant-a", [])).size,
    0,
    "no ids means no read",
  );
});

test("the press and the mark stay hidden from a role that cannot see money", () => {
  const actions = readFileSync("app/(client)/payments/actions.ts", "utf8");
  assert.ok(actions.includes("canSeeMoney(role)"), "the action refuses a role without money");
  assert.ok(actions.includes('"CRM_UNAUTHORIZED"'), "and the refusal is the shared error");
  const panel = readFileSync("components/client/payments/PaymentRefundPanel.tsx", "utf8");
  assert.ok(panel.includes("canRefund ?"), "the panel shows no press without the right");
  assert.ok(
    panel.includes("Refunds are off") === false && panel.includes("PAYMENT_REFUND.off"),
    "the database message comes from one place",
  );
  const page = readFileSync("app/(client)/payments/[id]/page.tsx", "utf8");
  assert.ok(page.includes("canRefund={showMoney && canWrite}"));
  const invoice = readFileSync("components/client/invoices/InvoicePayments.tsx", "utf8");
  assert.ok(invoice.includes("showMoney && payment.refundedOn"));
  assert.ok(invoice.includes("PAYMENT_REFUND.invoiceLine"));
});

test("the invoice's own money never counts a refunded payment", () => {
  const reader = readFileSync("lib/db/customer-invoices.ts", "utf8");
  assert.ok(
    reader.includes("receivedOnly(payments).reduce"),
    "the detail paid amount leaves a refunded payment out",
  );
  assert.ok(reader.includes("paymentsEmbed("), "the payments embed asks for the mark only with the column");
});
