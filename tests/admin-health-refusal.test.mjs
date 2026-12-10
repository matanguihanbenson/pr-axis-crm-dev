import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * SEC-105. An anonymous call to either admin health route is a refusal (403),
 * not a 500 workflow failure, and a refused request writes no health row and
 * no `_read_failed` line.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP admin health refusal gates: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

mock.module("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => new Headers(),
}));

const { GET: moduleHealth } = await import("@/app/api/admin/module-health/route");
const { GET: tenantHealth } = await import("@/app/api/admin/tenant-health/route");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });

async function workflowFailureRows() {
  const { count, error } = await service
    .from("health_events")
    .select("id", { count: "exact", head: true })
    .eq("code", "CRM_WORKFLOW_FAILED");
  assert.equal(error, null, String(error));
  return count ?? 0;
}

let logs = [];
const originalError = console.error;

beforeAll(() => {
  console.error = (...args) => logs.push(args.map(String).join(" "));
});

afterAll(() => {
  console.error = originalError;
});

test("module-health with no session answers 403 and writes no health row", async () => {
  const before = await workflowFailureRows();

  const response = await moduleHealth(
    new Request("http://localhost/api/admin/module-health?window=daily"),
  );

  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.code, "CRM_UNAUTHORIZED");
  assert.equal(await workflowFailureRows(), before, "a refusal writes no health row");
  assert.equal(
    logs.filter((line) => line.includes("read_failed")).length,
    0,
    "a refusal is not logged as a workflow failure",
  );
});

test("tenant-health checks the guard before the tenantId and answers 403", async () => {
  const before = await workflowFailureRows();

  const missingTenant = await tenantHealth(
    new Request("http://localhost/api/admin/tenant-health?window=daily"),
  );
  assert.equal(missingTenant.status, 403, "no 400 before the guard");
  assert.equal((await missingTenant.json()).code, "CRM_UNAUTHORIZED");

  const withTenant = await tenantHealth(
    new Request(
      "http://localhost/api/admin/tenant-health?window=daily&tenantId=00000000-0000-0000-0000-000000000000",
    ),
  );
  assert.equal(withTenant.status, 403);

  assert.equal(await workflowFailureRows(), before, "a refusal writes no health row");
});
