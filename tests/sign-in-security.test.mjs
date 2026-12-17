import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";
import { createClient } from "@supabase/supabase-js";

/**
 * Sign-in and security: the coarse IP rule, the tenant-scoped event table with
 * own-account reads only, signing out other sessions while keeping the current
 * one, and the 90-day prune.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP sign-in security: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { coarseIp } = await import("@/lib/auth/coarse-ip");
const { recordSignInEvent, recordSignInEventSafely, listOwnSignInEvents } = await import(
  "@/lib/db/sign-in-security"
);

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const password = `SignIn-${stamp}`;
const tenants = [];
const users = [];
const sessionIds = [];

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Sign-in QA ${label}`,
      slug: `sign-in-qa-${stamp}-${label}`,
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

async function createOwner(tenantId, label) {
  const email = `sign-in-${stamp}-${label}@example.com`;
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
    .insert({ tenant_id: tenantId, user_id: userId, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId })
    .eq("id", userId);
  assert.equal(profile.error, null, String(profile.error));
  return { email, userId };
}

let tenantA;
let tenantB;
let userA;
let userB;

beforeAll(async () => {
  const migration = readFileSync("supabase/migrations/20261218010000_sign_in_events.sql", "utf8");
  await db.unsafe(migration);
  await db.unsafe(migration);
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1200));

  tenantA = await createTenant("a");
  tenantB = await createTenant("b");
  userA = await createOwner(tenantA, "a");
  userB = await createOwner(tenantB, "b");
});

afterAll(async () => {
  for (const id of sessionIds) {
    await db`delete from auth.sessions where id = ${id}::uuid`;
  }
  for (const tenantId of tenants) {
    await service.from("sign_in_events").delete().eq("tenant_id", tenantId);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const userId of users) await service.auth.admin.deleteUser(userId);
  await db.close();
});

test("an IP is kept only as a coarse prefix", () => {
  assert.equal(coarseIp("203.0.113.45"), "203.0.113.0/24");
  assert.equal(coarseIp("2001:db8:abcd:12::1"), "2001:db8:abcd::/48");
  assert.equal(coarseIp("unknown"), null);
  assert.equal(coarseIp(""), null);
  assert.equal(coarseIp(null), null);
});

test("a stored event keeps the coarse prefix and the browser, never the full IP", async () => {
  const recorded = await recordSignInEvent(service, {
    tenantId: tenantA,
    userId: userA.userId,
    result: "failed",
    userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36",
    ip: "198.51.100.77",
  });
  assert.equal(recorded.ok, true, JSON.stringify(recorded));

  const { data, error } = await service
    .from("sign_in_events")
    .select("result, user_agent, ip_prefix")
    .eq("tenant_id", tenantA)
    .eq("user_id", userA.userId)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(data.result, "failed");
  assert.equal(data.ip_prefix, "198.51.100.0/24");
  assert.match(data.user_agent, /Chrome/);
  assert.ok(!JSON.stringify(data).includes("198.51.100.77"));
});

test("a signed-in user reads only their own events and cannot write", async () => {
  const signedInOther = await recordSignInEvent(service, {
    tenantId: tenantB,
    userId: userB.userId,
    result: "signed_in",
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari/605.1",
    ip: "192.0.2.9",
  });
  assert.equal(signedInOther.ok, true);

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await client.auth.signInWithPassword({
    email: userA.email,
    password,
  });
  assert.equal(signed.error, null, String(signed.error));

  const own = await listOwnSignInEvents(client, tenantA, userA.userId, 20);
  assert.equal(own.ok, true, JSON.stringify(own));
  assert.equal(own.data.length, 1);
  assert.equal(own.data[0].result, "failed");
  assert.ok(!own.data.some((row) => row.user_agent?.includes("Macintosh")));

  const other = await listOwnSignInEvents(client, tenantB, userB.userId, 20);
  assert.equal(other.ok, true, JSON.stringify(other));
  assert.equal(other.data.length, 0);

  const write = await client.from("sign_in_events").insert({
    tenant_id: tenantA,
    user_id: userA.userId,
    result: "signed_in",
  });
  assert.ok(write.error, "an authenticated client cannot write sign-in events");

  await client.auth.signOut();
});

test("other sessions are signed out while the current session and other users stay", async () => {
  const current = crypto.randomUUID();
  const otherOne = crypto.randomUUID();
  const otherTwo = crypto.randomUUID();
  const otherUserSession = crypto.randomUUID();
  sessionIds.push(current, otherOne, otherTwo, otherUserSession);

  for (const [userId, id] of [
    [userA.userId, current],
    [userA.userId, otherOne],
    [userA.userId, otherTwo],
    [userB.userId, otherUserSession],
  ]) {
    await db`insert into auth.sessions (id, user_id, created_at, updated_at)
      values (${id}::uuid, ${userId}::uuid, now(), now())`;
  }

  const revoked = await service.rpc("revoke_other_user_sessions", {
    p_user_id: userA.userId,
    p_keep_session_id: current,
  });
  assert.equal(revoked.error, null, String(revoked.error));
  assert.ok(revoked.data >= 2);

  const remaining = [];
  for (const id of sessionIds) {
    const rows = await db`select id from auth.sessions where id = ${id}::uuid`;
    if (rows.length === 1) remaining.push(rows[0].id);
  }
  assert.ok(remaining.includes(current), "the current session stays");
  assert.ok(remaining.includes(otherUserSession), "another user's session stays");
  assert.ok(!remaining.includes(otherOne), "other session one is signed out");
  assert.ok(!remaining.includes(otherTwo), "other session two is signed out");
});

test("the safe recorder stores a coarse-prefix event and never throws on a failed write", async () => {
  await recordSignInEventSafely(service, {
    tenantId: tenantA,
    userId: userA.userId,
    result: "signed_in",
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/132.0",
    ip: "198.51.100.200",
  });
  const stored = await service
    .from("sign_in_events")
    .select("result, user_agent, ip_prefix")
    .eq("tenant_id", tenantA)
    .eq("user_id", userA.userId)
    .eq("result", "signed_in")
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  assert.equal(stored.error, null, String(stored.error));
  assert.equal(stored.data.ip_prefix, "198.51.100.0/24");
  assert.match(stored.data.user_agent, /Firefox/);
  assert.ok(!JSON.stringify(stored.data).includes("198.51.100.200"));

  await recordSignInEventSafely(service, {
    tenantId: tenantA,
    userId: "00000000-0000-0000-0000-000000000000",
    result: "failed",
    userAgent: null,
    ip: "unknown",
  });
});

test("the prune keeps 90 days and deletes older events", async () => {
  const oldId = crypto.randomUUID();
  const freshId = crypto.randomUUID();
  await db`insert into sign_in_events (id, tenant_id, user_id, result, created_at)
    values (${oldId}::uuid, ${tenantA}::uuid, ${userA.userId}::uuid, 'failed', now() - interval '91 days'),
           (${freshId}::uuid, ${tenantA}::uuid, ${userA.userId}::uuid, 'signed_in', now() - interval '10 days')`;

  const pruned = await service.rpc("prune_sign_in_events", { p_keep_days: 90 });
  assert.equal(pruned.error, null, String(pruned.error));
  assert.ok(pruned.data >= 1);

  const oldRows = await db`select id from sign_in_events where id = ${oldId}::uuid`;
  const freshRows = await db`select id from sign_in_events where id = ${freshId}::uuid`;
  assert.equal(oldRows.length, 0);
  assert.equal(freshRows.length, 1);
});
