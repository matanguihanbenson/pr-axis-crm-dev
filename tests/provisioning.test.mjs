import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Phase 2 gates. Runs against the dev database with the service role, and
 * covers the two audit blockers: approval must leave the plan's modules on,
 * and a tenant with no owner must be repairable. Mail is captured, never sent.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl || !process.env.CREDENTIALS_ENCRYPTION_KEY) {
  console.log("SKIP provisioning gates: dev Supabase or the encryption key is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const sent = [];
mock.module("@/lib/providers/platform", () => ({
  sendPlatformMessage: async (message) => {
    sent.push(message);
  },
}));

const invitedUsers = [];
let inviteBehavior = "create";
mock.module("@/lib/auth/login-invite", () => ({
  sendLoginInvite: async (admin, email) => {
    if (inviteBehavior === "already-registered") {
      throw new AppError("CRM_LOGIN_INVITE_FAILED", {
        detail: {
          email,
          providerError: "A user with this email address has already been registered",
        },
      });
    }
    const created = await admin.auth.admin.createUser({
      email,
      password: `Invite-${Date.now()}`,
      email_confirm: true,
    });
    if (created.error) throw new Error(created.error.message);
    invitedUsers.push(created.data.user.id);
    return { userId: created.data.user.id };
  },
}));

const {
  createTenantWithOnboarding,
  sendOnboardingLink,
  approveTenant,
  repairTenantOwner,
  regenerateOnboardingCode,
} = await import("@/lib/db/onboarding");
const { enablePlanModules } = await import("@/lib/db/tenant-plan");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });

const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const startedAt = new Date().toISOString();
const createdTenants = [];
const createdUsers = [];
const actor = { actorId: null, actorRole: "praxis_admin" };
let tenantCounter = 0;

async function createTenant(label) {
  const result = await createTenantWithOnboarding(
    service,
    {
      businessName: `Provision QA ${label} ${stamp}`,
      slug: `provision-qa-${stamp}-${label}`,
      businessAddress: null,
      timezone: "Asia/Manila",
      contactName: `Owner ${label}`,
      contactEmail: `provision-${stamp}-${label}@example.com`,
      contactPhone: `+1555${String(stamp).slice(-6)}${label.length}`,
      plan: "crm_system",
      provider: "plivo",
      phoneNumber: `+1555${String(stamp).slice(-7)}${tenantCounter++}`,
    },
    actor,
  );
  assert.equal(result.ok, true, result.ok ? "" : String(result.error));
  createdTenants.push(result.data.tenant.id);
  return result.data;
}

async function liveInvites(tenantId) {
  const { data, error } = await service
    .from("onboarding_invites")
    .select("id, expires_at, sent_at, invalidated_at, used_at")
    .eq("tenant_id", tenantId)
    .is("used_at", null)
    .is("invalidated_at", null);
  assert.equal(error, null, String(error));
  return data ?? [];
}

async function moduleState(tenantId) {
  const { data, error } = await service
    .from("tenant_modules")
    .select("module_id, enabled")
    .eq("tenant_id", tenantId);
  assert.equal(error, null, String(error));
  return new Map((data ?? []).map((row) => [row.module_id, row.enabled]));
}

// audit_log has no PostgREST grant for the service role, which is the point of
// an append-only log, so the gate reads it with the database connection.
async function auditActions(tenantId) {
  const rows = await db`select action from public.audit_log where tenant_id = ${tenantId}`;
  return rows.map((row) => row.action);
}

async function createOwnerUser(label) {
  const email = `provision-owner-${stamp}-${label}@example.com`;
  const created = await service.auth.admin.createUser({
    email,
    password: `Owner-${stamp}`,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  createdUsers.push(created.data.user.id);
  return { email, userId: created.data.user.id };
}

beforeAll(async () => {
  const admin = await service.auth.admin.createUser({
    email: `provision-admin-${stamp}@example.com`,
    password: `Admin-${stamp}`,
    email_confirm: true,
  });
  assert.equal(admin.error, null, String(admin.error));
  actor.actorId = admin.data.user.id;
  createdUsers.push(admin.data.user.id);
  const promoted = await service
    .from("profiles")
    .update({ role: "praxis_admin" })
    .eq("id", actor.actorId);
  assert.equal(promoted.error, null, String(promoted.error));
});

afterAll(async () => {
  for (const tenantId of createdTenants) {
    await service.from("onboarding_progress").delete().eq("tenant_id", tenantId);
    await service.from("onboarding_invites").delete().eq("tenant_id", tenantId);
    await service.from("tenant_module_features").delete().eq("tenant_id", tenantId);
    await service.from("tenant_modules").delete().eq("tenant_id", tenantId);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("contacts").delete().eq("tenant_id", tenantId);
  }
  for (const tenantId of createdTenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const userId of [...createdUsers, ...invitedUsers]) {
    await service.auth.admin.deleteUser(userId);
  }
  await db.close();
});

test("creating a client issues one live code that expires in seven days", async () => {
  const { tenant, invite } = await createTenant("create");
  assert.equal(tenant.status, "onboarding");
  assert.match(invite.code, /^\d{6}$/);

  const [live] = await liveInvites(tenant.id);
  assert.ok(live);
  const days = (new Date(live.expires_at).getTime() - Date.now()) / 86_400_000;
  assert.ok(days > 6.9 && days <= 7.01, `expires in ${days.toFixed(2)} days`);

  assert.ok((await auditActions(tenant.id)).includes("tenant.created"));
});

test("sending the link twice keeps exactly one live invite and audits each send", async () => {
  const { tenant } = await createTenant("send");
  sent.length = 0;

  const first = await sendOnboardingLink(service, tenant, "email", actor);
  assert.equal(first.ok, true, first.ok ? "" : String(first.error));
  const second = await sendOnboardingLink(service, tenant, "email", actor);
  assert.equal(second.ok, true, second.ok ? "" : String(second.error));

  assert.equal(sent.length, 2, "each send posts one message");
  assert.equal(first.data.code, second.data.code, "the same live code is re-sent");
  assert.equal((await liveInvites(tenant.id)).length, 1);
  const actions = await auditActions(tenant.id);
  assert.equal(actions.filter((action) => action === "onboarding.link_sent").length, 2);
});

test("a paused client receives no link and keeps its status", async () => {
  const { tenant } = await createTenant("paused");
  await service.from("tenants").update({ status: "paused" }).eq("id", tenant.id);
  sent.length = 0;

  await assert.rejects(
    () => sendOnboardingLink(service, { ...tenant, status: "paused" }, "email", actor),
    (error) => error instanceof AppError && error.code === "CRM_VALIDATION_FAILED",
  );
  assert.equal(sent.length, 0, "nothing is sent to a paused client");
  assert.equal((await liveInvites(tenant.id)).length, 1, "no fresh code is issued either");

  const { data } = await service
    .from("tenants")
    .select("status")
    .eq("id", tenant.id)
    .single();
  assert.equal(data.status, "paused");
});

test("regenerating the code invalidates the old one and leaves one live invite", async () => {
  const { tenant } = await createTenant("regenerate");
  const [before] = await liveInvites(tenant.id);

  const regenerated = await regenerateOnboardingCode(service, tenant.id, "email", actor);
  assert.equal(regenerated.ok, true, regenerated.ok ? "" : String(regenerated.error));
  assert.notEqual(regenerated.data.code, before.code);

  const live = await liveInvites(tenant.id);
  assert.equal(live.length, 1);
  assert.ok((await auditActions(tenant.id)).includes("onboarding.code_regenerated"));
});

test("approval turns the plan's modules on and links the existing owner", async () => {
  const { tenant } = await createTenant("approve");
  const owner = await createOwnerUser("approve");
  await service
    .from("tenants")
    .update({ status: "ready_for_review", contact_email: owner.email })
    .eq("id", tenant.id);
  await service.from("tenant_modules").delete().eq("tenant_id", tenant.id);
  sent.length = 0;

  const approved = await approveTenant(service, tenant.id, actor);
  assert.equal(approved.ok, true, approved.ok ? "" : String(approved.error));
  assert.equal(approved.data.status, "active");

  const modules = await moduleState(tenant.id);
  assert.equal(modules.get("core_crm"), true);
  assert.equal(modules.get("missed_call"), true);

  const { data: members } = await service
    .from("tenant_members")
    .select("user_id, role")
    .eq("tenant_id", tenant.id);
  assert.equal(members.length, 1);
  assert.equal(members[0].user_id, owner.userId);
  assert.equal(members[0].role, "client_admin");
  assert.equal(sent.length, 1, "an existing login gets the membership notice");
  assert.ok((await auditActions(tenant.id)).includes("tenant.approved"));
});

test("a failed approval leaves the tenant retryable and the retry succeeds", async () => {
  const { tenant } = await createTenant("retry");
  await service.from("tenants").update({ status: "ready_for_review" }).eq("id", tenant.id);
  const modulesBefore = await moduleState(tenant.id);

  inviteBehavior = "already-registered";
  try {
    await assert.rejects(
      () => approveTenant(service, tenant.id, actor),
      (error) => error instanceof AppError && error.code === "CRM_LOGIN_INVITE_FAILED",
    );
  } finally {
    inviteBehavior = "create";
  }

  const { data: afterFailure } = await service
    .from("tenants")
    .select("status")
    .eq("id", tenant.id)
    .single();
  assert.equal(afterFailure.status, "ready_for_review", "a failed approval is not left active");
  assert.deepEqual(
    await moduleState(tenant.id),
    modulesBefore,
    "a failed approval writes no module change",
  );

  const retried = await approveTenant(service, tenant.id, actor);
  assert.equal(retried.ok, true, retried.ok ? "" : String(retried.error));
  assert.equal(retried.data.status, "active");
  const modules = await moduleState(tenant.id);
  assert.equal(modules.get("core_crm"), true);
  assert.equal(modules.get("missed_call"), true);
});

test("a tenant with no owner account is repaired from the client record", async () => {
  const { tenant } = await createTenant("repair");
  const owner = await createOwnerUser("repair");
  await service
    .from("tenants")
    .update({ status: "active", contact_email: owner.email })
    .eq("id", tenant.id);
  await service.from("tenant_members").delete().eq("tenant_id", tenant.id);

  const repaired = await repairTenantOwner(service, tenant.id, actor);
  assert.equal(repaired.ok, true, repaired.ok ? "" : String(repaired.error));
  assert.equal(repaired.data.userId, owner.userId);

  const { data: members } = await service
    .from("tenant_members")
    .select("user_id, role")
    .eq("tenant_id", tenant.id);
  assert.equal(members.length, 1);
  assert.equal(members[0].role, "client_admin");
  assert.ok((await auditActions(tenant.id)).includes("tenant.owner_repaired"));

  const again = await repairTenantOwner(service, tenant.id, actor);
  assert.equal(again.ok, true);
  const { data: stillOne } = await service
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", tenant.id);
  assert.equal(stillOne.length, 1, "repairing twice never creates a second owner");
});

test("repair refuses to replace an owner who is already linked", async () => {
  const { tenant } = await createTenant("owner-conflict");
  const first = await createOwnerUser("owner-first");
  const second = await createOwnerUser("owner-second");
  await service
    .from("tenants")
    .update({ status: "active", contact_email: first.email })
    .eq("id", tenant.id);
  assert.equal((await repairTenantOwner(service, tenant.id, actor)).ok, true);

  await service.from("tenants").update({ contact_email: second.email }).eq("id", tenant.id);
  await assert.rejects(
    () => repairTenantOwner(service, tenant.id, actor),
    (error) => error instanceof AppError && error.code === "CRM_TENANT_ALREADY_HAS_OWNER",
  );

  const { data: members } = await service
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", tenant.id);
  assert.equal(members.length, 1);
  assert.equal(members[0].user_id, first.userId);
});

test("enabling plan modules never switches an add-on off", async () => {
  const { tenant } = await createTenant("modules");
  await service.from("tenant_modules").upsert(
    {
      tenant_id: tenant.id,
      module_id: "extra_channel",
      enabled: true,
      enabled_at: new Date().toISOString(),
      enabled_by: actor.actorId,
    },
    { onConflict: "tenant_id,module_id" },
  );

  const enabled = await enablePlanModules(service, tenant.id, actor.actorId);
  assert.equal(enabled.ok, true, enabled.ok ? "" : String(enabled.error));
  const modules = await moduleState(tenant.id);
  assert.equal(modules.get("extra_channel"), true, "an add-on the admin turned on stays on");
  assert.equal(modules.get("core_crm"), true);
  assert.equal(modules.get("missed_call"), true);
});
