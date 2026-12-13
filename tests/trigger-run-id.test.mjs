/**
 * The run key and the run lock, by behaviour.
 *
 * Proves: two different contact events inside ten minutes each get their own
 * run and their own POST; an event is reported delivered only when its own run
 * reached `ok`; a run left open past ten minutes is reclaimed once, not forever;
 * and a retry of one event never opens a second run or sends a second POST.
 *
 * Cannot prove: that n8n really sends the message behind a delivered run, that
 * Postgres enforces the unique index on `run_id` (a fake admin does that here),
 * or how a real clock and real latency behave under load.
 */
import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));

// The settings read falls through to this variable, so no database is needed.
process.env.N8N_WEBHOOK_BASE_URL = "https://n8n.test";

const { triggerMissedCall } = await import("../lib/n8n/triggers.ts");
const { triggerRunId } = await import("../lib/n8n/run-id.ts");

const tenantId = "11111111-1111-4111-8111-111111111111";
const contactId = "22222222-2222-4222-8222-222222222222";
const realNow = Date.now;
let clock = Date.parse("2026-12-13T10:00:00.000Z");

/** A fake service-role client: in-memory tables and the one unique index that matters. */
function createAdmin(state) {
  const tables = {
    tenants: [
      {
        id: tenantId,
        slug: "test",
        business_name: "Test Co",
        status: "active",
        workflow_paused: false,
        workflows_paused: false,
        deleted_at: null,
      },
    ],
    contacts: [
      {
        id: contactId,
        tenant_id: tenantId,
        name: "Caller",
        phone: "+15550001111",
        email: null,
        source: "phone",
        last_activity_at: null,
        replied: false,
        booked: false,
        no_show: false,
        job_done: false,
        review_left: false,
      },
    ],
    tenant_modules: [{ tenant_id: tenantId, module_id: "missed_call", enabled: true, config: {} }],
    tenant_module_features: [],
    platform_modules: [],
    platform_module_features: [],
    workflow_runs: state.runs,
    health_events: state.health,
  };

  function builder(table) {
    const filters = [];
    let mode = "select";
    let payload = null;
    let inserted = null;

    const matches = () =>
      (tables[table] ?? []).filter((row) =>
        filters.every(([op, column, value]) => {
          if (op === "eq") return row[column] === value;
          if (op === "lt") return row[column] < value;
          if (op === "is") return value === null ? row[column] == null : row[column] === value;
          return true;
        }),
      );

    function resolveAll() {
      if (mode === "update") {
        const hit = matches();
        for (const row of hit) Object.assign(row, payload);
        return { data: hit.map((row) => ({ id: row.id })), error: null };
      }
      return { data: matches(), error: null };
    }

    const api = {
      select() {
        return api;
      },
      returns() {
        return api;
      },
      order() {
        return api;
      },
      limit() {
        return api;
      },
      eq(column, value) {
        filters.push(["eq", column, value]);
        return api;
      },
      lt(column, value) {
        filters.push(["lt", column, value]);
        return api;
      },
      is(column, value) {
        filters.push(["is", column, value]);
        return api;
      },
      insert(row) {
        mode = "insert";
        if (table === "workflow_runs" && tables.workflow_runs.some((run) => run.run_id === row.run_id)) {
          inserted = {
            data: null,
            error: { code: "23505", message: "duplicate key value violates unique constraint" },
          };
          return api;
        }
        const created = { id: crypto.randomUUID(), created_at: new Date(Date.now()).toISOString(), ...row };
        tables[table].push(created);
        inserted = { data: created, error: null };
        return api;
      },
      update(patch) {
        mode = "update";
        payload = patch;
        return api;
      },
      maybeSingle() {
        return Promise.resolve({ data: matches()[0] ?? null, error: null });
      },
      single() {
        return Promise.resolve(inserted ?? { data: matches()[0] ?? null, error: null });
      },
      then(onOk, onFail) {
        return Promise.resolve(resolveAll()).then(onOk, onFail);
      },
    };

    return api;
  }

  return { from: (table) => builder(table) };
}

function fresh() {
  const state = { runs: [], health: [], posts: [], gate: null };
  const admin = createAdmin(state);

  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    state.posts.push({ url, runId: body.runId });
    if (state.gate) await state.gate;
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  return { admin, state };
}

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(() => {
  Date.now = () => clock;
});

afterAll(() => {
  Date.now = realNow;
});

test("two contact events inside ten minutes each get their own run and their own POST", async () => {
  const { admin, state } = fresh();
  clock += 1000;

  const first = await triggerMissedCall(admin, tenantId, contactId, "call-A");
  clock += 1000;
  const second = await triggerMissedCall(admin, tenantId, contactId, "call-B");

  assert.equal(first.delivered, true, first.reason ?? "");
  assert.equal(second.delivered, true, second.reason ?? "");
  assert.equal(state.posts.length, 2, "each event is posted");
  assert.equal(state.runs.length, 2, "each event opens its own run");
  assert.notEqual(state.posts[0].runId, state.posts[1].runId);
});

test("an event is not reported delivered while its own run is still open", async () => {
  const { admin, state } = fresh();
  const runId = triggerRunId({ tenantId, moduleId: "missed_call", event: "missed-call", eventKey: "call-X" });
  state.runs.push({
    id: crypto.randomUUID(),
    tenant_id: tenantId,
    run_id: runId,
    status: "open",
    created_at: new Date(Date.now()).toISOString(),
  });

  const result = await triggerMissedCall(admin, tenantId, contactId, "call-X");

  assert.equal(result.delivered, false, "an open run is not a delivered run");
  assert.equal(state.posts.length, 0);
  assert.equal(state.runs.length, 1);
});

test("a run that already delivered is reported delivered and is not posted again", async () => {
  const { admin, state } = fresh();
  const runId = triggerRunId({ tenantId, moduleId: "missed_call", event: "missed-call", eventKey: "call-Y" });
  state.runs.push({
    id: crypto.randomUUID(),
    tenant_id: tenantId,
    run_id: runId,
    status: "ok",
    created_at: new Date(Date.now()).toISOString(),
  });

  const result = await triggerMissedCall(admin, tenantId, contactId, "call-Y");

  assert.equal(result.delivered, true);
  assert.equal(state.posts.length, 0, "a delivered run is not sent twice");
});

test("a run left open past ten minutes is reclaimed once, not forever", async () => {
  const { admin, state } = fresh();
  clock += 60_000;
  const runId = triggerRunId({ tenantId, moduleId: "missed_call", event: "missed-call", eventKey: "call-Z" });
  state.runs.push({
    id: crypto.randomUUID(),
    tenant_id: tenantId,
    run_id: runId,
    status: "open",
    created_at: new Date(clock - 11 * 60 * 1000).toISOString(),
  });

  const reclaimed = await triggerMissedCall(admin, tenantId, contactId, "call-Z");
  assert.equal(reclaimed.delivered, true, reclaimed.reason ?? "");
  assert.equal(state.posts.length, 1, "the stuck event is sent");
  assert.equal(state.runs.length, 1, "the same run is reused");
  assert.ok(
    Date.parse(state.runs[0].created_at) > clock - 11 * 60 * 1000,
    "the reclaimed run is dated to the new attempt",
  );

  const again = await triggerMissedCall(admin, tenantId, contactId, "call-Z");
  assert.equal(again.delivered, false, "the reclaim happens once");
  assert.equal(state.posts.length, 1, "a second retry does not send again");
});

test("a failed run is tried again once", async () => {
  const { admin, state } = fresh();
  const runId = triggerRunId({ tenantId, moduleId: "missed_call", event: "missed-call", eventKey: "call-F" });
  state.runs.push({
    id: crypto.randomUUID(),
    tenant_id: tenantId,
    run_id: runId,
    status: "failed",
    created_at: new Date(clock).toISOString(),
  });

  const result = await triggerMissedCall(admin, tenantId, contactId, "call-F");

  assert.equal(result.delivered, true, result.reason ?? "");
  assert.equal(state.posts.length, 1);
});

test("a retry of one event while the first POST hangs keeps one run and one POST", async () => {
  const { admin, state } = fresh();
  let release;
  state.gate = new Promise((resolve) => {
    release = resolve;
  });

  const first = triggerMissedCall(admin, tenantId, contactId, "call-H");
  await tick();

  const retry = await triggerMissedCall(admin, tenantId, contactId, "call-H");
  assert.equal(retry.delivered, false, "the retry has no delivered run of its own");
  assert.equal(state.posts.length, 1, "the retry sends nothing");
  assert.equal(state.runs.length, 1, "the retry opens no second run");
  assert.equal(state.posts[0].runId, triggerRunId({ tenantId, moduleId: "missed_call", event: "missed-call", eventKey: "call-H" }));

  state.gate = null;
  release();
  assert.equal((await first).delivered, true);
});

test("two events with no identity of their own do not share a run", async () => {
  const { admin, state } = fresh();
  clock += 1000;

  const first = await triggerMissedCall(admin, tenantId, contactId);
  const second = await triggerMissedCall(admin, tenantId, contactId);

  assert.equal(first.delivered, true, first.reason ?? "");
  assert.equal(second.delivered, true, second.reason ?? "");
  assert.equal(state.posts.length, 2);
});
