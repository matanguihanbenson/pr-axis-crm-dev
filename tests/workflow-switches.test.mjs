/**
 * Per-workflow switches by behaviour on the trigger path.
 *
 * Proves: a workflow switched off is not posted while another workflow still
 * posts; the master switch off stops every workflow; and a workflow missing
 * from the stored switch map defaults to on.
 */
import { mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));

process.env.N8N_WEBHOOK_BASE_URL = "https://n8n.test";

const { triggerMissedCall, triggerNewInquiry } = await import("../lib/n8n/triggers.ts");

const tenantId = "11111111-1111-4111-8111-111111111111";
const contactId = "22222222-2222-4222-8222-222222222222";

function createAdmin(state) {
  const tables = {
    tenants: [
      {
        id: tenantId,
        slug: "test",
        business_name: "Test Co",
        status: "active",
        workflows_paused: state.paused,
        workflow_switches: state.switches,
        deleted_at: null,
      },
    ],
    contacts: [
      {
        id: contactId,
        tenant_id: tenantId,
        name: "Caller",
        phone: "+15550001111",
        email: "caller@example.test",
        source: "phone",
        last_activity_at: null,
        replied: false,
        booked: false,
        no_show: false,
        job_done: false,
        review_left: false,
      },
    ],
    tenant_modules: [
      { tenant_id: tenantId, module_id: "missed_call", enabled: true, config: {} },
      { tenant_id: tenantId, module_id: "instant_reply", enabled: true, config: {} },
    ],
    tenant_module_features: [
      {
        tenant_id: tenantId,
        module_id: "missed_call",
        feature_id: "missed_call",
        enabled: true,
      },
      {
        tenant_id: tenantId,
        module_id: "instant_reply",
        feature_id: "instant_auto_reply",
        enabled: true,
      },
    ],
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
        const created = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...row };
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

function fresh({ switches = {}, paused = false } = {}) {
  const state = { runs: [], health: [], posts: [], switches, paused };
  const admin = createAdmin(state);
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    state.posts.push({ url, runId: body.runId });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  return { admin, state };
}

test("a workflow switched off does not send while another still does", async () => {
  const { admin, state } = fresh({
    switches: { "pr-axis-missed-call": false },
  });

  const missed = await triggerMissedCall(admin, tenantId, contactId, "call-off");
  assert.equal(missed.delivered, false);
  assert.equal(state.posts.length, 0, "the off workflow did not post");

  const inquiry = await triggerNewInquiry(admin, tenantId, contactId, "inquiry-on");
  assert.equal(inquiry.delivered, true, inquiry.reason ?? "");
  assert.equal(state.posts.length, 1, "the other workflow still posts");
  assert.equal(state.runs.length, 1, "only the workflow that sends opens a run");
});

test("the master switch off stops everything", async () => {
  const { admin, state } = fresh({
    paused: true,
    switches: {
      "pr-axis-missed-call": true,
      "pr-axis-instant-reply": true,
    },
  });

  const missed = await triggerMissedCall(admin, tenantId, contactId, "call-master");
  const inquiry = await triggerNewInquiry(admin, tenantId, contactId, "inquiry-master");
  assert.equal(missed.delivered, false);
  assert.equal(inquiry.delivered, false);
  assert.equal(state.posts.length, 0, "nothing posts while the master switch is off");
  assert.equal(state.runs.length, 0);
});

test("a workflow missing from the stored state defaults to on", async () => {
  const { admin, state } = fresh({ switches: {} });

  const missed = await triggerMissedCall(admin, tenantId, contactId, "call-default");
  const inquiry = await triggerNewInquiry(admin, tenantId, contactId, "inquiry-default");
  assert.equal(missed.delivered, true, missed.reason ?? "");
  assert.equal(inquiry.delivered, true, inquiry.reason ?? "");
  assert.equal(state.posts.length, 2);
});
