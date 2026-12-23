import { beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));

let runConnectionCheck;
let connectionBadge;
let lastCheckedLine;
let CONNECTION_STATUS;

beforeAll(async () => {
  ({ runConnectionCheck } = await import("@/lib/integrations/connection-test"));
  ({ connectionBadge, lastCheckedLine, CONNECTION_STATUS } = await import(
    "@/lib/integration-checks"
  ));
});

const row = {
  id: "telephony",
  name: "Telephony",
  does: "Sends and receives texts and calls on your business number.",
  actionHref: "/settings?tab=connections",
  ready: true,
};

function fetchReturning(response) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, method: init?.method, auth: init?.headers?.Authorization });
    return response();
  };
  fn.calls = calls;
  return fn;
}

function setPlivoEnv() {
  process.env.PLIVO_AUTH_ID = "MA_TEST";
  process.env.PLIVO_AUTH_TOKEN = "test-token";
}

test("a working key passes with one read-only GET", async () => {
  setPlivoEnv();
  const fake = fetchReturning(
    () => new Response(JSON.stringify({ account_type: "standard" }), { status: 200 }),
  );
  const result = await runConnectionCheck("telephony", fake);
  assert.equal(result.ok, true);
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].method, "GET");
  assert.match(fake.calls[0].url, /^https:\/\/api\.plivo\.com\/v1\/Account\/MA_TEST\/$/);
  assert.match(String(fake.calls[0].auth), /^Basic /);
});

test("a refused key fails with the provider's own words", async () => {
  setPlivoEnv();
  const fake = fetchReturning(
    () =>
      new Response(JSON.stringify({ error: "Authentication failed: bad auth token" }), {
        status: 401,
      }),
  );
  const result = await runConnectionCheck("telephony", fake);
  assert.equal(result.ok, false);
  assert.equal(result.message, "Authentication failed: bad auth token");
});

test("a provider that never answers fails as a timeout", async () => {
  setPlivoEnv();
  const fake = async () => {
    const error = new Error("The operation was aborted due to timeout");
    error.name = "TimeoutError";
    throw error;
  };
  const result = await runConnectionCheck("telephony", fake);
  assert.equal(result.ok, false);
  assert.equal(result.message, "The service did not answer in time.");
});

test("a connection with no safe read is not tested at all", async () => {
  const fake = fetchReturning(() => new Response("{}", { status: 200 }));
  const result = await runConnectionCheck("inbound-mail", fake);
  assert.equal(result.ok, false);
  assert.equal(result.unsupported, true);
  assert.equal(fake.calls.length, 0);
});

test("the badge says needs a check after a failed check, and connected after a pass", () => {
  const failed = connectionBadge(row, {
    ok: false,
    message: "Authentication failed",
    checkedAt: new Date().toISOString(),
  });
  assert.equal(failed.label, CONNECTION_STATUS.needsCheck);
  assert.equal(failed.tone, "warn");
  assert.match(String(failed.line), /last check failed/);

  const passed = connectionBadge(row, { ok: true, message: null, checkedAt: new Date().toISOString() });
  assert.equal(passed.label, CONNECTION_STATUS.ready);
  assert.equal(passed.tone, "ok");

  const missing = connectionBadge({ ...row, ready: false }, null);
  assert.equal(missing.label, CONNECTION_STATUS.missing);
});

test("the quiet line says today at the business time", () => {
  const line = lastCheckedLine(
    "2026-12-23T06:02:00.000Z",
    "Asia/Manila",
    new Date("2026-12-23T09:00:00.000Z"),
  );
  assert.equal(line, "Last checked: today at 14:02.");

  const older = lastCheckedLine(
    "2026-12-20T06:02:00.000Z",
    "Asia/Manila",
    new Date("2026-12-23T09:00:00.000Z"),
  );
  assert.equal(older, "Last checked: on 20 December at 14:02.");
});
