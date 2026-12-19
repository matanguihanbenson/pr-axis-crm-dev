import { afterAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Leaving an unfinished signup removes its placeholder tenant. The Auth user is
 * removed only when it has no other business, and it goes before the tenant so
 * a failed user delete keeps the tenant whole.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP signup discard gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { discardUnverifiedSignup } = await import("@/lib/db/signup");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const password = `PraxisDiscard-${stamp}`;
const tenantIds = [];
const userIds = [];

async function makeUser(label) {
  const created = await service.auth.admin.createUser({
    email: `signup-discard-${stamp}-${label}@example.com`,
    password,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  userIds.push(created.data.user.id);
  return created.data.user.id;
}

async function makeTenant(label, status) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Signup Discard QA ${label}`,
      slug: `signup-discard-qa-${stamp}-${label}`,
      status,
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${tenantIds.length + 1}`,
      a2p_status: "not_required",
      timezone: "Asia/Manila",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenantIds.push(data.id);
  return data.id;
}

async function makeMember(tenantId, userId) {
  const { error } = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: userId, role: "client_admin" });
  assert.equal(error, null, String(error));
}

async function markCreatedBySignup(tenantId, userId) {
  const { error } = await service.rpc("audit_log_insert", {
    p_tenant_id: tenantId,
    p_actor_id: userId,
    p_actor_role: "client_admin",
    p_action: "tenant.created",
    p_target_type: "tenant",
    p_target_id: tenantId,
    p_detail: { source: "signup" },
  });
  assert.equal(error, null, String(error));
}

afterAll(async () => {
  for (const tenantId of tenantIds) {
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const userId of userIds) {
    await service.auth.admin.deleteUser(userId).catch(() => {});
  }
  await db.close();
});

test("an unverified signup user with no other business loses the placeholder tenant and the Auth user", async () => {
  const userId = await makeUser("alone");
  const tenantId = await makeTenant("alone", "onboarding");
  await makeMember(tenantId, userId);
  await markCreatedBySignup(tenantId, userId);

  const result = await discardUnverifiedSignup(service, tenantId, userId);
  assert.equal(result.ok, true, String(result.error));
  assert.equal(result.data.discarded, true);

  const tenants = await db`select id from public.tenants where id = ${tenantId}`;
  assert.equal(tenants.length, 0);
  const users = await db`select id from auth.users where id = ${userId}`;
  assert.equal(users.length, 0);
});

test("a signup user who also belongs to another business keeps the Auth user and the other membership", async () => {
  const userId = await makeUser("shared");
  const placeholderId = await makeTenant("shared-placeholder", "onboarding");
  const otherId = await makeTenant("shared-other", "active");
  await makeMember(placeholderId, userId);
  await makeMember(otherId, userId);
  await markCreatedBySignup(placeholderId, userId);

  const result = await discardUnverifiedSignup(service, placeholderId, userId);
  assert.equal(result.ok, true, String(result.error));
  assert.equal(result.data.discarded, true);

  const placeholder = await db`select id from public.tenants where id = ${placeholderId}`;
  assert.equal(placeholder.length, 0);
  const users = await db`select id from auth.users where id = ${userId}`;
  assert.equal(users.length, 1, "the Auth user stays for the other business");
  const membership = await db`select tenant_id from public.tenant_members
    where user_id = ${userId} and tenant_id = ${otherId}`;
  assert.equal(membership.length, 1, "the other business membership stays");
});
