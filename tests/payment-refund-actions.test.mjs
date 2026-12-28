import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const { resetRefundRuleProbe } = await import("@/lib/db/payment-refunds");
const { attachRefundMarks, markPaymentRefunded, refundsOff, undoPaymentRefund } = await import(
  "@/lib/db/customer-payment-refunds"
);

/** A small stand-in for the payment requests the refund writes make. */
function fakeClient(options = {}) {
  const { column = true, rpcResult = true } = options;
  const calls = [];
  function execute(call) {
    if (call.select === "refunded_at") {
      return column ? { data: [], error: null } : { data: null, error: { code: "42703" } };
    }
    return { data: [], error: null };
  }
  const client = {
    from(table) {
      const call = { table, filters: [], select: null };
      calls.push(call);
      const builder = {
        select(columns) {
          call.select = columns;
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
    rpc(name, args) {
      calls.push({ rpc: name, args });
      return Promise.resolve({ data: rpcResult, error: null });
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
  const marked = mark.calls.find((call) => call.rpc);
  assert.ok(marked, "the refund goes through the database function");
  assert.deepEqual(marked.args, {
    p_tenant: "tenant-a",
    p_payment: "p1",
    p_day: "2026-12-20",
    p_reason: null,
  });

  resetRefundRuleProbe();
  const undo = fakeClient();
  await undoPaymentRefund(undo.client, "tenant-b", "p1");
  const cleared = undo.calls.find((call) => call.rpc);
  assert.deepEqual(cleared.args, {
    p_tenant: "tenant-b",
    p_payment: "p1",
  });
});

test("a refund marks the full amount once, and a second press changes nothing", async () => {
  resetRefundRuleProbe();
  const first = fakeClient({ rpcResult: true });
  const marked = await markPaymentRefunded(first.client, "tenant-a", "p1", {
    day: "2026-12-20",
    reason: "Wrong card",
    userId: "user-1",
  });
  assert.equal(marked.ok, true);
  assert.equal(marked.data.changed, true);
  const write = first.calls.find((call) => call.rpc);
  assert.deepEqual(write.args, {
    p_tenant: "tenant-a",
    p_payment: "p1",
    p_day: "2026-12-20",
    p_reason: "Wrong card",
  });

  resetRefundRuleProbe();
  const second = fakeClient({ rpcResult: false });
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
  const undo = fakeClient({ rpcResult: true });
  const result = await undoPaymentRefund(undo.client, "tenant-a", "p1");
  assert.equal(result.ok, true);
  assert.equal(result.data.changed, true);
  const write = undo.calls.find((call) => call.rpc);
  assert.deepEqual(write.args, {
    p_tenant: "tenant-a",
    p_payment: "p1",
  });
});

test("the refund writes through the database function, never a direct table update", async () => {
  const source = readFileSync("lib/db/customer-payment-refunds.ts", "utf8");
  assert.ok(source.includes('rpc("mark_customer_invoice_payment_refunded"'));
  assert.ok(source.includes('rpc("undo_customer_invoice_payment_refund"'));
  assert.equal(source.includes(".update("), false, "the table stays read-only to the signed-in role");
  const migration = readFileSync(
    "supabase/migrations/20261228250000_invoice_payment_refund_writes.sql",
    "utf8",
  );
  assert.ok(migration.includes("security definer"));
  assert.ok(migration.includes("public.app_current_tenant_id()"));
  assert.ok(migration.includes("public.app_current_role() is distinct from 'client_admin'"));
  assert.ok(migration.includes("grant execute on function public.mark_customer_invoice_payment_refunded"));
  assert.ok(migration.includes("grant execute on function public.undo_customer_invoice_payment_refund"));
  assert.equal(
    migration.includes("grant update") || migration.includes("grant all"),
    false,
    "no wider table grant is added",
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
    calls.some((call) => call.rpc),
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
  assert.ok(invoice.includes("payment.refundedOn"));
  assert.ok(invoice.includes("PAYMENT_REFUND.invoiceLine"));
});

test("the list row and the invoice reach the payment page before a refund", () => {
  const list = readFileSync("app/(client)/payments/page.tsx", "utf8");
  assert.ok(
    list.includes("rowHref={(payment) => `/payments/${payment.id}`}") &&
      list.includes("<RowNavigator>") &&
      list.includes("</RowNavigator>"),
    "the whole list row opens the payment and its click is wired",
  );
  assert.ok(
    list.includes("href={`/payments/${payment.id}`}") && list.includes("PAYMENT_REFUND.received"),
    "the Received status also opens the payment",
  );
  const invoice = readFileSync("components/client/invoices/InvoicePayments.tsx", "utf8");
  assert.ok(
    invoice.includes("showMoney ? (") && invoice.includes("href={`/payments/${payment.id}`}"),
    "the invoice shows the payment link before and after a refund",
  );
  assert.ok(invoice.includes("PAYMENT_REFUND.open"));
});

test("the invoice's own money never counts a refunded payment", () => {
  const reader = readFileSync("lib/db/customer-invoices.ts", "utf8");
  assert.ok(
    reader.includes("sumPayments(row.payments)"),
    "the detail paid amount leaves a refunded payment out from the raw rows",
  );
  assert.equal(
    reader.includes("receivedOnly(payments).reduce((sum, payment) => sum + payment.amountCents, 0)"),
    false,
    "the mapped rows do not carry refunded_at, so they cannot be filtered again",
  );
  assert.ok(reader.includes("paymentsEmbed("), "the payments embed asks for the mark only with the column");
});
