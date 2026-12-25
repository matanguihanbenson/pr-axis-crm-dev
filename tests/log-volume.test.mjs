import { beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Log volume: a signed-out request makes no failing database call, a timer run
 * that found nothing writes no line, a timer run that did work writes one short
 * line, and a real failure still writes one.
 */

mock.module("server-only", () => ({}));

const cookieJar = [];
mock.module("next/headers", () => ({
  cookies: async () => ({
    getAll: () => cookieJar,
    set: () => {},
  }),
}));

const rpcCalls = [];
let rpcError = null;
mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => ({
    rpc: async (name) => {
      rpcCalls.push(name);
      return rpcError ? { data: null, error: rpcError } : { data: null, error: null };
    },
  }),
}));

const errors = [];
const realError = console.error;
console.error = (...args) => {
  errors.push(args.map(String).join(" "));
};

const { getAppContext } = await import("@/lib/db/app-context");
const { timerRunLine } = await import("@/lib/timer-runs");
const { recordTimerRun } = await import("@/lib/db/timer-runs");

function fakeAdmin() {
  const inserts = [];
  return {
    inserts,
    from(table) {
      return {
        insert: async (row) => {
          inserts.push({ table, row });
          return { error: null };
        },
      };
    },
  };
}

beforeAll(() => {
  assert.equal(typeof getAppContext, "function");
});

test("a signed-out request makes no context call and writes no line", async () => {
  cookieJar.length = 0;
  rpcCalls.length = 0;
  errors.length = 0;

  const context = await getAppContext();

  assert.equal(context, null);
  assert.equal(rpcCalls.length, 0, "no app_context call without a session cookie");
  assert.equal(errors.length, 0, "no server line for a signed-out visitor");
});

test("a real failure with a session still writes one line", async () => {
  cookieJar.length = 0;
  cookieJar.push({ name: "sb-test-auth-token", value: "token" });
  rpcCalls.length = 0;
  errors.length = 0;
  rpcError = { code: "42501", message: "permission denied for function app_context" };

  const context = await getAppContext();

  assert.equal(context, null);
  assert.equal(rpcCalls.length, 1, "a session makes the one context call");
  assert.equal(errors.length, 1, "a real failure still writes one line");
  assert.match(errors[0], /app_context_unavailable/);

  rpcError = null;
});

test("an empty timer run has no line", () => {
  assert.equal(timerRunLine("/api/cron/webhooks", { sent: 0, failed: 0, skipped: 0 }), null);
  assert.equal(
    timerRunLine("/api/cron/automations", { ok: 0, failed: 0, skipped: 0 }),
    null,
  );
});

test("a timer run that did work writes one short line, and a failure says so", async () => {
  const quiet = fakeAdmin();
  await recordTimerRun(quiet, "/api/cron/webhooks", { sent: 0, failed: 0, skipped: 0 });
  assert.equal(quiet.inserts.length, 0, "an empty run writes nothing");

  const busy = fakeAdmin();
  await recordTimerRun(
    busy,
    "/api/cron/webhooks",
    { sent: 3, failed: 1, skipped: 0 },
    new Date("2026-12-25T10:00:00.000Z"),
  );
  assert.equal(busy.inserts.length, 1, "one line per run that did work");
  const row = busy.inserts[0].row;
  assert.equal(busy.inserts[0].table, "timer_runs");
  assert.equal(row.route, "/api/cron/webhooks");
  assert.equal(row.outcome, "failed");
  assert.equal(row.message, "3 sent, 1 failed");
  assert.equal(row.ran_at, "2026-12-25T10:00:00.000Z");

  const fine = fakeAdmin();
  await recordTimerRun(fine, "/api/cron/automations", { ok: 2, skipped: 1, failed: 0 });
  assert.equal(fine.inserts.length, 1);
  assert.equal(fine.inserts[0].row.outcome, "ok");
  assert.equal(fine.inserts[0].row.message, "2 done, 1 skipped");
});

test("both timer routes record one line from the run result", () => {
  const webhooks = readFileSync("app/api/cron/webhooks/route.ts", "utf8");
  const automations = readFileSync("app/api/cron/automations/route.ts", "utf8");
  for (const route of [webhooks, automations]) {
    assert.equal((route.match(/recordTimerRun\(/g) ?? []).length, 1, "one line per run");
  }
  assert.match(webhooks, /recordTimerRun\(admin, "\/api\/cron\/webhooks", result\)/);
  assert.match(automations, /recordTimerRun\(admin, "\/api\/cron\/automations", \{/);
});

test("the health screen reads our own table and never searches the logs", () => {
  const health = readFileSync("lib/db/health.ts", "utf8");
  const screen = readFileSync("app/(admin)/admin/page.tsx", "utf8");
  assert.match(health, /from\("timer_runs"\)/);
  assert.match(screen, /listTimerRuns\(supabase\)/);
  assert.match(screen, /Timer runs in the last 24 hours/);

  for (const text of [health, screen]) {
    assert.ok(!/edge_logs|postgres_logs|api\.supabase\.com|analytics\/endpoints/.test(text));
  }
});

// Keep the runner's own output clean after the spy.
test("restore the console", () => {
  console.error = realError;
  assert.equal(typeof console.error, "function");
});
