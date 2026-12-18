import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * A failed activity log write must not block the action. The service role is
 * replaced with a fake that fails the activity insert, then a real contact
 * action must still succeed and a health event insert must be attempted.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP activity log failure test: Supabase environment is not set.");
  process.exit(0);
}

const healthInserts = [];
const emptyQuery = {
  eq: () => emptyQuery,
  is: () => emptyQuery,
  in: () => emptyQuery,
  limit: () => emptyQuery,
  maybeSingle: async () => ({ data: null, error: null }),
};
const failingAdmin = {
  from(table) {
    if (table === "activity_log") {
      return {
        insert: async () => ({ error: { message: "activity log unavailable" } }),
      };
    }
    return {
      select: () => emptyQuery,
      insert: (payload) => {
        if (table === "health_events") healthInserts.push(payload);
        return {
          select: () => ({
            single: async () => ({ data: null, error: { message: "health store unavailable" } }),
          }),
        };
      },
      update: () => ({ eq: async () => ({ error: null }) }),
    };
  },
};

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const tenants = [];
const users = [];
let tenantId;
let userId;
let session;

mock.module("@/lib/supabase/admin", () => ({ getAdminSupabase: () => failingAdmin }));
const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...sessionModule,
  getClientSession: async () => session,
  getEnabledFeatureKeys: async () => ["core_crm:quotes"],
  getEnabledModuleIds: async () => ["core_crm"],
}));
const supabaseModule = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({
  ...supabaseModule,
  getServerSupabase: async () => service,
}));

const { createPersonAction } = await import("@/app/(client)/contacts/actions");

beforeAll(async () => {
  const migration = readFileSync("supabase/migrations/20261218080000_activity_log.sql", "utf8");
  await db.unsafe(migration);
  await db.unsafe(migration);
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1200));

  const tenant = await service
    .from("tenants")
    .insert({
      business_name: `Activity failure QA ${stamp}`,
      slug: `activity-failure-qa-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}7`,
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  tenantId = tenant.data.id;
  tenants.push(tenantId);

  const email = `activity-failure-${stamp}@example.com`;
  const created = await service.auth.admin.createUser({ email, password: "Test-pass-1234", email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  userId = created.data.user.id;
  users.push(userId);
  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: userId, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));

  session = {
    ok: true,
    data: {
      userId,
      email,
      profile: { full_name: "Ana Cruz", email },
      tenant: { id: tenantId, timezone: "UTC" },
      role: "client_admin",
      businesses: [],
    },
  };
});

afterAll(async () => {
  for (const id of tenants) {
    await service.from("contacts").delete().eq("tenant_id", id);
    await service.from("companies").delete().eq("tenant_id", id);
    await service.from("activity_log").delete().eq("tenant_id", id);
    await service.from("tenant_members").delete().eq("tenant_id", id);
    await service.from("tenants").delete().eq("id", id);
  }
  for (const id of users) await service.auth.admin.deleteUser(id);
  await db.close();
});

test("a failed activity write does not block the contact action and reports a health event", async () => {
  const phone = `+1555${String(stamp).slice(-6)}8`;
  const result = await createPersonAction({
    name: "Mark Rivera",
    phone,
    email: `mark-${stamp}@example.com`,
    company: "",
  });
  assert.equal(result.error, null, JSON.stringify(result));
  assert.equal(result.created, true, JSON.stringify(result));

  const saved = await service
    .from("contacts")
    .select("id, name")
    .eq("tenant_id", tenantId)
    .eq("phone", phone)
    .maybeSingle();
  assert.equal(saved.error, null, String(saved.error));
  assert.equal(saved.data?.name, "Mark Rivera");

  const logged = await service
    .from("activity_log")
    .select("id")
    .eq("tenant_id", tenantId);
  assert.equal(logged.error, null, String(logged.error));
  assert.equal(logged.data.length, 0);

  assert.ok(
    healthInserts.some(
      (row) => row.code === "CRM_DATA_FAILED" && row.detail?.stage === "activity-log",
    ),
    `expected an activity-log health event, got ${JSON.stringify(healthInserts)}`,
  );
});
