import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const {
  PAYMENT_REFUND_COLUMN,
  countsAsReceived,
  refundRuleReady,
  resetRefundRuleProbe,
  withoutRefunded,
} = await import("@/lib/db/payment-refunds");

/** A tiny stand-in for one PostgREST request. */
function fakeRequest(columnExists) {
  const calls = [];
  const request = {
    calls,
    is(column, operator, value) {
      calls.push([column, operator, value]);
      return request;
    },
  };
  const client = {
    from() {
      return {
        select() {
          return {
            limit: async () =>
              columnExists
                ? { error: null }
                : { error: { code: "42703", message: "column does not exist" } },
          };
        },
      };
    },
  };
  return { client, request };
}

test("a database without the column reads the old way, and the rule stays off", async () => {
  resetRefundRuleProbe();
  const { client, request } = fakeRequest(false);
  assert.equal(await refundRuleReady(client), false);
  const same = await withoutRefunded(client, request);
  assert.equal(same, request, "the request is untouched");
  assert.deepEqual(request.calls, [], "no filter on a column that does not exist");
});

test("once the column is there, the rule adds the one filter, and asks once", async () => {
  resetRefundRuleProbe();
  const { client, request } = fakeRequest(true);
  assert.equal(await refundRuleReady(client), true);
  await withoutRefunded(client, request);
  assert.deepEqual(request.calls, [[PAYMENT_REFUND_COLUMN, "is", null]]);
  assert.equal(PAYMENT_REFUND_COLUMN, "refunded_at");

  const second = fakeRequest(true);
  await withoutRefunded(second.client, second.request);
  assert.deepEqual(second.request.calls, [["refunded_at", "is", null]], "the probe is cached");
});

test("a row already in memory counts as nothing when it was refunded", () => {
  assert.equal(countsAsReceived({ refunded_at: null }), true);
  assert.equal(countsAsReceived({ refunded_at: "2026-11-04T00:00:00.000Z" }), false);
  assert.equal(countsAsReceived({}), true);
});

test("the migration is additive only and keeps the refund day as the one mark", () => {
  const sql = readFileSync("supabase/migrations/20261228230000_invoice_payment_refunds.sql", "utf8");
  assert.ok(sql.includes("add column if not exists refunded_at timestamptz"));
  assert.ok(sql.includes("add column if not exists refund_reason text"));
  assert.ok(sql.includes("add column if not exists refunded_by uuid"));
  assert.equal(sql.includes("update "), false, "no data change");
  assert.equal(sql.includes("delete from"), false);
  assert.equal(sql.includes("create or replace function"), false, "no function rewritten here");
});

test("the rule lives in one module and no other file names the column", () => {
  const rule = readFileSync("lib/db/payment-refunds.ts", "utf8");
  assert.ok(rule.includes('export const PAYMENT_REFUND_COLUMN = "refunded_at"'));
  assert.ok(rule.includes("export async function withoutRefunded"));
});

test("the money readings go through the one rule", () => {
  const files = [
    "lib/db/client-worth.ts",
    "lib/db/money-received.ts",
    "lib/db/month-page.ts",
    "lib/db/year-page.ts",
    "lib/db/tax-set-aside.ts",
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const reads = (source.match(/from\("customer_invoice_payments"\)/g) ?? []).length;
    assert.ok(source.includes("withoutRefunded("), `${file} uses the rule`);
    assert.equal(
      (source.match(/withoutRefunded\(/g) ?? []).length,
      reads,
      `${file} wraps every payments read`,
    );
  }
  assert.equal(
    (readFileSync("lib/db/tax-set-aside.ts", "utf8").match(/withoutRefunded\(/g) ?? []).length,
    2,
    "the 90 day read and the quarter read both use it",
  );
});
