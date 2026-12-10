import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * SEC-005. The shared n8n key writes only against a contact of the tenant in
 * the request. A contact id from another tenant is refused before any row.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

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
      stage: "New",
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

function payload(tenantId, leadId) {
  return {
    tenantId,
    leadId,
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

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  contactA = await makeContact(tenantA, "a");
  contactB = await makeContact(tenantB, "b");
});

afterAll(async () => {
  if (created.length > 0) {
    await service.from("messages").delete().in("tenant_id", created);
    await service.from("workflow_runs").delete().in("tenant_id", created);
    await service.from("health_events").delete().in("tenant_id", created);
    await service.from("contacts").delete().in("tenant_id", created);
    await service.from("tenants").delete().in("id", created);
  }
});

test("a write-back for another tenant's contact is refused and writes nothing", async () => {
  const response = await writeBack(payload(tenantA, contactB));

  assert.equal(response.status, 404);
  assert.equal(response.body.code, "CRM_CONTACT_NOT_FOUND");

  const messages = await service.from("messages").select("id").eq("tenant_id", tenantA);
  assert.equal(messages.data?.length, 0, "no message is recorded");
  const runs = await service.from("workflow_runs").select("id").eq("tenant_id", tenantA);
  assert.equal(runs.data?.length, 0, "no run is recorded");
});

test("a write-back for the tenant's own contact is recorded", async () => {
  const response = await writeBack(payload(tenantA, contactA));

  assert.equal(response.status, 200, JSON.stringify(response.body));
  const messages = await service.from("messages").select("contact_id").eq("tenant_id", tenantA);
  assert.equal(messages.data?.length, 1);
  assert.equal(messages.data[0].contact_id, contactA);
  const runs = await service.from("workflow_runs").select("contact_id").eq("tenant_id", tenantA);
  assert.equal(runs.data?.length, 1);
  assert.equal(runs.data[0].contact_id, contactA);
});
