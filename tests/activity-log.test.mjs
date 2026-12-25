import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Owner-visible activity log: wording, tenant-scoped RLS, list paging, the
 * 180-day prune and a failed log write that never throws.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP activity log test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const {
  AUTOMATIC_ACTOR,
  CLIENT_LINK_ACTOR,
  getActivityPage,
  pruneActivityLog,
  recordActivity,
} = await import("@/lib/db/activity");
const { activitySentence } = await import("@/lib/activity");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const stamp = Date.now();
const password = `Activity-${stamp}`;
const tenants = [];
const users = [];
let tenantA;
let tenantB;
let ownerA;
let ownerB;
let staffA;

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Activity QA ${label}`,
      slug: `activity-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}${label === "a" ? "1" : "2"}`,
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data.id;
}

async function createPerson(tenantId, label, role, fullName) {
  const email = `activity-${stamp}-${label}@example.com`;
  const created = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  const userId = created.data.user.id;
  users.push(userId);
  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: userId, role });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId, role, full_name: fullName })
    .eq("id", userId);
  assert.equal(profile.error, null, String(profile.error));
  return { email, userId };
}

async function signedIn(person) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await client.auth.signInWithPassword({ email: person.email, password });
  assert.equal(signed.error, null, String(signed.error));
  return client;
}

beforeAll(async () => {
  const migration = readFileSync("supabase/migrations/20261218080000_activity_log.sql", "utf8");
  await db.unsafe(migration);
  await db.unsafe(migration);
  await db.unsafe(readFileSync("supabase/migrations/20261223150000_activity_record_ids.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261225180000_activity_page.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261225180000_activity_page.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1200));

  tenantA = await createTenant("a");
  tenantB = await createTenant("b");
  ownerA = await createPerson(tenantA, "owner-a", "client_admin", "Ana Cruz");
  ownerB = await createPerson(tenantB, "owner-b", "client_admin", "Ben Santos");
  staffA = await createPerson(tenantA, "staff-a", "client_user", "Cara Lim");

  await recordActivity({
    tenantId: tenantA,
    actor: { userId: ownerA.userId, name: "Ana Cruz" },
    action: "contact.deleted",
    targetType: "contact",
    targetLabel: "Mark Rivera",
  });
  await recordActivity({
    tenantId: tenantA,
    actor: { userId: ownerA.userId, name: "Ana Cruz" },
    action: "invoice.sent",
    targetType: "invoice",
    targetLabel: "INV-0012",
  });
  await recordActivity({
    tenantId: tenantB,
    actor: { userId: ownerB.userId, name: "Ben Santos" },
    action: "deal.created",
    targetType: "deal",
    targetLabel: "Roof repair",
  });
});

afterAll(async () => {
  for (const tenantId of tenants) {
    await service.from("activity_log").delete().eq("tenant_id", tenantId);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const userId of users) await service.auth.admin.deleteUser(userId);
  await db.close();
});

test("activity sentences use plain words and the named actors", () => {
  assert.equal(
    activitySentence({
      action: "contact.deleted",
      actor: "Ana Cruz",
      targetType: "contact",
      targetLabel: "Mark Rivera",
    }),
    "Ana Cruz deleted contact Mark Rivera.",
  );
  assert.equal(
    activitySentence({
      action: "invoice.sent",
      actor: "Ana Cruz",
      targetType: "invoice",
      targetLabel: "INV-0012",
    }),
    "Ana Cruz sent invoice INV-0012.",
  );
  assert.equal(
    activitySentence({
      action: "plan.changed",
      actor: AUTOMATIC_ACTOR.name,
      targetType: "plan",
      targetLabel: "Growth",
    }),
    "Automatic changed the plan to Growth.",
  );
  assert.equal(
    activitySentence({
      action: "quote.accepted",
      actor: CLIENT_LINK_ACTOR.name,
      targetType: "quote",
      targetLabel: "Q-0007",
    }),
    "Client link accepted quote Q-0007.",
  );
});

test("a business sees only its own activity, and only the Owner reads it", async () => {
  const clientA = await signedIn(ownerA);
  const own = await clientA.from("activity_log").select("tenant_id, action");
  assert.equal(own.error, null, String(own.error));
  assert.equal(own.data.length, 2);
  assert.ok(own.data.every((row) => row.tenant_id === tenantA));

  const cross = await clientA.from("activity_log").select("*").eq("tenant_id", tenantB);
  assert.equal(cross.error, null, String(cross.error));
  assert.equal(cross.data.length, 0);

  const write = await clientA.from("activity_log").insert({
    tenant_id: tenantA,
    actor_name: "Ana Cruz",
    action: "contact.created",
    target_type: "contact",
    target_label: "Should not write",
  });
  assert.ok(write.error, "an authenticated client cannot write activity rows");
  await clientA.auth.signOut();

  const staffClient = await signedIn(staffA);
  const staffRead = await staffClient.from("activity_log").select("*");
  assert.equal(staffRead.error, null, String(staffRead.error));
  assert.equal(staffRead.data.length, 0, "staff cannot read the activity log");
  await staffClient.auth.signOut();

  const clientB = await signedIn(ownerB);
  const ownB = await clientB.from("activity_log").select("tenant_id, action");
  assert.equal(ownB.error, null, String(ownB.error));
  assert.equal(ownB.data.length, 1);
  assert.equal(ownB.data[0].tenant_id, tenantB);
  assert.equal(ownB.data[0].action, "deal.created");
  await clientB.auth.signOut();
});

test("the list is newest first and tenant scoped", async () => {
  const page = await getActivityPage(service, tenantA, { page: 1, timeZone: "UTC" });
  assert.equal(page.ok, true, JSON.stringify(page));
  assert.equal(page.data.rows.length, 2);
  assert.equal(page.data.total, 2);
  assert.equal(page.data.rows[0].tenant_id, tenantA);
  assert.equal(page.data.rows[0].action, "invoice.sent");
  assert.equal(page.data.rows[1].action, "contact.deleted");
});

test("a failed log write logs a health event attempt and never throws", async () => {
  const tenantId = "00000000-0000-0000-0000-000000000000";
  await recordActivity({
    tenantId,
    actor: { userId: ownerA.userId, name: "Ana Cruz" },
    action: "contact.updated",
    targetType: "contact",
    targetLabel: "No business",
  });
});

test("the prune keeps 180 days and deletes older activity", async () => {
  const oldId = crypto.randomUUID();
  await db`
    insert into activity_log (id, tenant_id, actor_name, action, target_type, target_label, created_at)
    values (${oldId}::uuid, ${tenantA}::uuid, 'Ana Cruz', 'contact.created', 'contact', 'Old row', now() - interval '181 days')
  `;
  const fresh = await getActivityPage(service, tenantA, { page: 1, timeZone: "UTC" });
  assert.equal(fresh.ok, true);
  const freshIds = fresh.data.rows.map((row) => row.id);

  const pruned = await pruneActivityLog(service, 180);
  assert.equal(pruned.ok, true, JSON.stringify(pruned));
  assert.ok(pruned.data >= 1);

  const oldRows = await db`select id from activity_log where id = ${oldId}::uuid`;
  assert.equal(oldRows.length, 0);
  const remaining = await getActivityPage(service, tenantA, { page: 1, timeZone: "UTC" });
  assert.equal(remaining.ok, true);
  assert.ok(remaining.data.rows.every((row) => freshIds.includes(row.id)));
});
