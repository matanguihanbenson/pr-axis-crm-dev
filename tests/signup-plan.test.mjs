import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * A new account starts on Starter, the free plan, and never on a paid plan it
 * has not bought. The sign-up path names the plan, and the column default says
 * the same thing for any other insert that leaves the plan out.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP sign-up plan test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = `${Date.now()}`;
const email = `signup-plan-${stamp}@example.com`;
const password = `Signup-Plan-${stamp}`;
const tenants = [];
let userId = null;

const { createSelfServeTenant } = await import("@/lib/db/signup");

beforeAll(async () => {
  await db.unsafe(
    (await import("node:fs")).readFileSync(
      "supabase/migrations/20261225160000_tenant_plan_default_starter.sql",
      "utf8",
    ),
  );
});

afterAll(async () => {
  for (const tenantId of tenants) {
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("onboarding_progress").delete().eq("tenant_id", tenantId);
    await service.from("tenant_modules").delete().eq("tenant_id", tenantId);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
    await service.from("profiles").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  if (userId) await service.auth.admin.deleteUser(userId).catch(() => undefined);
  await db.close();
});

test("a sign-up through the app path starts on Starter", async () => {
  const created = await createSelfServeTenant(service, { email, password });
  assert.equal(created.ok, true, JSON.stringify(created));
  if (!created.ok) return;

  userId = created.data.userId;
  tenants.push(created.data.tenant.id);

  assert.equal(created.data.tenant.plan, "starter", "the returned business is on Starter");

  const [row] = await db`select plan from public.tenants where id = ${created.data.tenant.id}`;
  assert.equal(row.plan, "starter", "the stored business is on Starter");

  const limits = await service.rpc("plan_limits_state", {
    p_tenant_id: created.data.tenant.id,
    p_day: new Date().toISOString().slice(0, 10),
  });
  assert.equal(limits.error, null, String(limits.error));
  assert.equal(limits.data.plan, "starter");
  assert.equal(limits.data.limits.businesses, 1, "the Starter ceiling is 1 business");
  assert.equal(limits.data.plans.crm_system.limits.businesses, 3);
});

test("the business can sign in and read its own Starter ceilings", async () => {
  assert.ok(userId, "the sign-up test ran first");
  const client = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await client.auth.signInWithPassword({ email, password });
  assert.equal(signed.error, null, String(signed.error));

  const state = await client.rpc("plan_limits_state", {
    p_tenant_id: tenants[0],
    p_day: new Date().toISOString().slice(0, 10),
  });
  assert.equal(state.error, null, String(state.error));
  assert.equal(state.data.plan, "starter");
  assert.equal(state.data.limits.businesses, 1);
  assert.equal(state.data.plans.starter.limits.businesses, 1);
});

test("the tenant plan default is Starter, so an insert that names no plan starts free", async () => {
  const [column] = await db`
    select column_default from information_schema.columns
    where table_schema = 'public' and table_name = 'tenants' and column_name = 'plan'
  `;
  assert.equal(column.column_default, "'starter'::text");

  const slug = `signup-default-${stamp}`;
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Signup default ${stamp}`,
      slug,
      contact_email: email,
      status: "onboarding",
    })
    .select("id, plan")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  assert.equal(data.plan, "starter", "a tenant insert without a plan starts on Starter");
});

test("the sign-up code says the plan it uses", async () => {
  const signup = (await import("node:fs")).readFileSync("lib/db/signup.ts", "utf8");
  assert.match(signup, /plan: "starter"/);
});
