import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * SEC-005 and SEC-303. The shared n8n key writes only against a contact of the
 * tenant in the request, and one run id writes one message and one run row. A
 * repeated run id is refused and writes nothing.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey) {
  console.log("SKIP n8n write-back gates: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("@/lib/n8n/config", () => ({
  getN8nWritebackKey: async () => "test-writeback-key",
}));

const { POST } = await import("@/app/api/n8n/log/route");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = databaseUrl ? connectDatabase(databaseUrl) : null;
const stamp = Date.now();
const created = [];

async function makeTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `n8n-writeback-${label}-${stamp}`,
      business_name: `n8n write-back ${label}`,
      status: "active",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  created.push(data.id);
  return data.id;
}

async function makeContact(tenantId, label) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: `Write-back ${label}`,
      phone: `+1555${String(stamp).slice(-6)}${label === "a" ? "1" : "2"}`,
      source: "manual",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function writeBack(body) {
  const response = await POST(
    new Request("http://localhost:3000/api/n8n/log", {
      method: "POST",
      headers: { "content-type": "application/json", "x-n8n-key": "test-writeback-key" },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.json() };
}

function payload(tenantId, leadId, runId = crypto.randomUUID()) {
  return {
    tenantId,
    leadId,
    runId,
    event: "booking_created",
    workflow: "booking-created",
    channel: "sms",
    body: "See you soon.",
    status: "ok",
  };
}

let tenantA;
let tenantB;
let contactA;
let contactB;

async function openRun(tenantId, runId) {
  const { error } = await service.from("workflow_runs").insert({
    tenant_id: tenantId,
    workflow: "booking-created",
    event: "booking_created",
    status: "open",
    detail: {},
    run_id: runId,
  });
  assert.equal(error, null, String(error));
}

beforeAll(async () => {
  if (db) {
    await db.unsafe(readFileSync("supabase/migrations/20261211000200_workflow_run_id.sql", "utf8"));
    await db.unsafe(readFileSync("supabase/migrations/20261211000400_open_runs.sql", "utf8"));
  }
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  contactA = await makeContact(tenantA, "a");
  contactB = await makeContact(tenantB, "b");
});

afterAll(async () => {
  await db?.close();
  if (created.length > 0) {
    await service.from("messages").delete().in("tenant_id", created);
    await service.from("workflow_runs").delete().in("tenant_id", created);
    await service.from("health_events").delete().in("tenant_id", created);
    await service.from("contacts").delete().in("tenant_id", created);
    await service.from("tenants").delete().in("id", created);
  }
});

test("a write-back for another tenant's contact is refused and writes nothing", async () => {
  const body = payload(tenantA, contactB);
  await openRun(tenantA, body.runId);
  const response = await writeBack(body);

  assert.equal(response.status, 404);
  assert.equal(response.body.code, "CRM_CONTACT_NOT_FOUND");

  const messages = await service.from("messages").select("id").eq("tenant_id", tenantA);
  assert.equal(messages.data?.length, 0, "no message is recorded");
  const runs = await service.from("workflow_runs").select("status").eq("tenant_id", tenantA);
  assert.equal(runs.data?.length, 1, "the open run stays alone");
  assert.equal(runs.data[0].status, "open", "a refused result writes nothing");
});

test("a write-back for the tenant's own contact closes the open run", async () => {
  const body = payload(tenantA, contactA);
  await openRun(tenantA, body.runId);
  const response = await writeBack(body);

  assert.equal(response.status, 200, JSON.stringify(response.body));
  const messages = await service.from("messages").select("contact_id").eq("tenant_id", tenantA);
  assert.equal(messages.data?.length, 1);
  assert.equal(messages.data[0].contact_id, contactA);
  const runs = await service
    .from("workflow_runs")
    .select("contact_id, run_id, status")
    .eq("tenant_id", tenantA)
    .eq("run_id", body.runId);
  assert.equal(runs.data?.length, 1);
  assert.equal(runs.data[0].contact_id, contactA);
  assert.equal(runs.data[0].status, "ok");
});

test("the same run id written twice writes one message and one run and answers plainly", async () => {
  const body = payload(tenantB, contactB);
  await openRun(tenantB, body.runId);
  const first = await writeBack(body);
  const second = await writeBack(body);

  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(second.status, 409);
  assert.equal(second.body.message, "This run was already recorded. The first result stands.");

  const messages = await service
    .from("messages")
    .select("id")
    .eq("tenant_id", tenantB);
  assert.equal(messages.data?.length, 1, "the duplicate writes no second message");
  const runs = await service
    .from("workflow_runs")
    .select("id")
    .eq("tenant_id", tenantB)
    .eq("run_id", body.runId);
  assert.equal(runs.data?.length, 1, "the duplicate writes no second run");
});

test("a write-back without a run id is refused", async () => {
  const body = payload(tenantA, contactA);
  delete body.runId;
  const response = await writeBack(body);

  assert.equal(response.status, 400);
  assert.equal(response.body.code, "CRM_VALIDATION_FAILED");
});

test("a result for a run the app never opened is refused", async () => {
  const body = payload(tenantA, contactA, crypto.randomUUID());
  const response = await writeBack(body);

  assert.equal(response.status, 409);
  assert.equal(
    response.body.message,
    "That run is not open. A result needs a run this app started.",
  );
  const runs = await service
    .from("workflow_runs")
    .select("id")
    .eq("tenant_id", tenantA)
    .eq("run_id", body.runId);
  assert.equal(runs.data?.length, 0);
});
