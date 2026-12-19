import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Account close, owner leave, removal reasons and team notices (D-513). The
 * last open Owner cannot close, leave or be removed. A non-last Owner can close
 * and loses access at once, and support can restore the account inside 30 days.
 * Removal stores its optional reason in the activity log and the removed
 * person's notice, and notices reach only the affected person and the Owners of
 * that business.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP account close team rules gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { closeOwnAccount, restoreClosedAccount } = await import("@/lib/db/account-close");
const { leaveBusiness, listTeamPeople, makeOwner, removePerson, TEAM_WORDS } = await import(
  "@/lib/db/team"
);
const { listMyTenants } = await import("@/lib/db/membership");
const { getClientNotificationFeed } = await import("@/lib/db/notification-feed");
const { ACCOUNT_CLOSE_WORDS, lastOwnerLine } = await import("@/lib/account-close");
const { teamNoticeCopy } = await import("@/lib/notifications");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const password = `Account-${stamp}`;
const tenants = [];
const users = [];
const clients = [];
let sequence = 0;

async function makeTenant(label) {
  const businessName = `Account QA ${label} ${stamp}`;
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: businessName,
      slug: `account-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      a2p_status: "not_required",
      currency_code: "USD",
      timezone: "UTC",
    })
    .select("id, business_name")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function makeUser(tenantId, label, role, fullName) {
  const email = `account-qa-${label}-${stamp}@example.com`;
  const created = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  const id = created.data.user.id;
  users.push(id);
  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: id, role });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({
      tenant_id: tenantId,
      active_tenant_id: tenantId,
      role,
      full_name: fullName,
    })
    .eq("id", id);
  assert.equal(profile.error, null, String(profile.error));
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await client.auth.signInWithPassword({ email, password });
  assert.equal(signed.error, null, String(signed.error));
  clients.push(client);
  return { client, id, email, fullName };
}

async function makeContact(tenantId, name) {
  sequence += 1;
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1555${String(stamp).slice(-5)}${String(sequence).padStart(4, "0")}`.slice(0, 20),
      email: `account-contact-${stamp}-${sequence}@example.com`,
      source: "manual",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function noticesFor(tenantId) {
  const { data, error } = await service
    .from("team_notices")
    .select("user_id, kind, audience, business_name, role, reason")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: true });
  assert.equal(error, null, String(error));
  return data ?? [];
}

async function feedText(client, tenantId, userId) {
  const items = await getClientNotificationFeed(client, tenantId, [], "UTC", userId);
  return items.map((item) => ({
    id: item.id,
    label: item.label,
    detail: item.detail,
    source: item.source,
  }));
}

beforeAll(async () => {
  const migration = readFileSync(
    "supabase/migrations/20261219000100_account_close_and_team_rules.sql",
    "utf8",
  );
  await db.unsafe(migration);
  await db.unsafe(migration);
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));
}, 90_000);

afterAll(async () => {
  for (const client of clients) {
    await client.auth.signOut().catch(() => undefined);
  }
  for (const id of tenants) {
    await service.from("team_notices").delete().eq("tenant_id", id);
    await service.from("activity_log").delete().eq("tenant_id", id);
    await service.from("audit_log").delete().eq("tenant_id", id);
    await service.from("contacts").delete().eq("tenant_id", id);
    await service.from("tenant_members").delete().eq("tenant_id", id);
  }
  for (const id of users) await service.auth.admin.deleteUser(id);
  for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  await db.close();
});

test("the refusal and notice lines are plain and name the business", () => {
  assert.equal(
    lastOwnerLine("Acme Studio"),
    "You are the only owner of Acme Studio. Make another owner first.",
  );
  assert.equal(TEAM_WORDS.lastOwnerOf("Acme Studio"), lastOwnerLine("Acme Studio"));
  assert.equal(ACCOUNT_CLOSE_WORDS.closedSignIn, "This account is closed. Contact pr-axis support to restore it.");
  assert.deepEqual(
    teamNoticeCopy({
      kind: "removed",
      audience: "affected",
      businessName: "Acme Studio",
      role: "client_user",
      reason: "Contract ended",
    }),
    {
      label: "You were removed from Acme Studio.",
      detail: "You were removed from Acme Studio. Reason: Contract ended",
    },
  );
});

test("the last owner cannot close, leave or be removed", async () => {
  const tenant = await makeTenant("solo");
  const owner = await makeUser(tenant.id, "solo-owner", "client_admin", "Solo Owner");
  const expected = `You are the only owner of ${tenant.business_name}. Make another owner first.`;

  const closed = await closeOwnAccount(owner.client);
  assert.equal(closed.ok, false, "the last owner cannot close the account");
  if (!closed.ok) {
    assert.equal(closed.error.code, "CRM_LAST_OWNER");
    assert.equal(closed.error.detail.line, expected);
  }

  const left = await leaveBusiness(owner.client);
  assert.equal(left.ok, false, "the last owner cannot leave the business");
  if (!left.ok) {
    assert.equal(left.error.code, "CRM_LAST_OWNER");
    assert.equal(left.error.detail.line, expected);
  }

  const removed = await removePerson(owner.client, owner.id);
  assert.equal(removed.ok, false, "the last owner cannot be removed");
  if (!removed.ok) assert.equal(removed.error.code, "CRM_CANNOT_REMOVE_OWNER");

  const profile = await service
    .from("profiles")
    .select("closed_at")
    .eq("id", owner.id)
    .single();
  assert.equal(profile.error, null, String(profile.error));
  assert.equal(profile.data.closed_at, null, "the refused presses leave the account open");

  const { data: members } = await service
    .from("tenant_members")
    .select("role")
    .eq("tenant_id", tenant.id)
    .eq("user_id", owner.id);
  assert.deepEqual(members, [{ role: "client_admin" }], "the owner stays in the business");
});

test("an owner who is not last can close and loses access, and support restores the account", async () => {
  const tenant = await makeTenant("pairclose");
  const ownerA = await makeUser(tenant.id, "pair-close-a", "client_admin", "Pair Owner A");
  const ownerB = await makeUser(tenant.id, "pair-close-b", "client_admin", "Pair Owner B");
  const contactId = await makeContact(tenant.id, `Kept Contact ${stamp}`);

  const closed = await closeOwnAccount(ownerA.client);
  assert.equal(closed.ok, true, JSON.stringify(closed));
  if (closed.ok) {
    assert.equal(closed.data.alreadyClosed, false);
    assert.ok(closed.data.businesses >= 1);
  }

  const profile = await service
    .from("profiles")
    .select("closed_at")
    .eq("id", ownerA.id)
    .single();
  assert.equal(profile.error, null, String(profile.error));
  assert.ok(profile.data.closed_at, "the account is marked closed");

  const sessions = await db`select count(*)::int as count from auth.sessions where user_id = ${ownerA.id}::uuid`;
  assert.equal(sessions[0].count, 0, "the closed login has no live session");

  const freshSignIn = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const blocked = await freshSignIn.auth.signInWithPassword({
    email: ownerA.email,
    password,
  });
  assert.ok(blocked.error, "the closed login cannot start a new session");

  const afterClose = await listMyTenants(ownerA.client);
  assert.equal(afterClose.ok, true, JSON.stringify(afterClose));
  if (afterClose.ok) {
    assert.equal(
      afterClose.data.some((business) => business.tenantId === tenant.id),
      false,
      "the closed account enters no business",
    );
  }

  const hidden = await ownerA.client
    .from("contacts")
    .select("id")
    .eq("tenant_id", tenant.id);
  assert.equal(hidden.error, null, String(hidden.error));
  assert.equal(hidden.data.length, 0, "the closed account reads no business data");

  const kept = await service.from("contacts").select("id").eq("id", contactId).single();
  assert.equal(kept.error, null, "the business data stays");
  const otherReads = await ownerB.client
    .from("contacts")
    .select("id")
    .eq("tenant_id", tenant.id);
  assert.equal(otherReads.error, null, String(otherReads.error));
  assert.equal(otherReads.data.length, 1, "the other owner still reads the business");

  const restored = await restoreClosedAccount(service, ownerA.id);
  assert.equal(restored.ok, true, JSON.stringify(restored));
  const reopened = await service
    .from("profiles")
    .select("closed_at")
    .eq("id", ownerA.id)
    .single();
  assert.equal(reopened.error, null, String(reopened.error));
  assert.equal(reopened.data.closed_at, null, "support clears the closed mark");

  const freshRestored = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const allowedAgain = await freshRestored.auth.signInWithPassword({
    email: ownerA.email,
    password,
  });
  assert.equal(allowedAgain.error, null, "the restored account can sign in again");
  if (!allowedAgain.error) clients.push(freshRestored);

  const afterRestore = await listMyTenants(ownerA.client);
  assert.equal(afterRestore.ok, true, JSON.stringify(afterRestore));
  if (afterRestore.ok) {
    assert.equal(
      afterRestore.data.some((business) => business.tenantId === tenant.id),
      true,
      "the restored account enters its business again",
    );
  }
  const readAgain = await ownerA.client
    .from("contacts")
    .select("id")
    .eq("tenant_id", tenant.id);
  assert.equal(readAgain.error, null, String(readAgain.error));
  assert.equal(readAgain.data.length, 1, "the restored account reads the kept data");

  const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
  await service.from("profiles").update({ closed_at: old }).eq("id", ownerA.id);
  const expired = await restoreClosedAccount(service, ownerA.id);
  assert.equal(expired.ok, false, "a close older than 30 days cannot be restored");
  if (!expired.ok) assert.equal(expired.error.code, "CRM_ACCOUNT_RESTORE_EXPIRED");
  await service.from("profiles").update({ closed_at: null }).eq("id", ownerA.id);
});

test("an owner who is not last can leave, and the last owner cannot leave afterwards", async () => {
  const tenant = await makeTenant("leave");
  const ownerA = await makeUser(tenant.id, "leave-a", "client_admin", "Leave Owner A");
  const ownerB = await makeUser(tenant.id, "leave-b", "client_admin", "Leave Owner B");

  const left = await leaveBusiness(ownerA.client);
  assert.equal(left.ok, true, JSON.stringify(left));
  if (left.ok) assert.equal(left.data, tenant.business_name);

  const { data: gone } = await service
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", tenant.id)
    .eq("user_id", ownerA.id);
  assert.deepEqual(gone, [], "the leaving owner has no membership");

  const notices = await noticesFor(tenant.id);
  assert.equal(notices.length, 2, "the leaver and the remaining owner each get one notice");
  const leaver = notices.find((row) => row.user_id === ownerA.id);
  const remaining = notices.find((row) => row.user_id === ownerB.id);
  assert.equal(leaver?.kind, "left");
  assert.equal(leaver?.audience, "affected");
  assert.equal(remaining?.kind, "left");
  assert.equal(remaining?.audience, "owner");
  assert.ok(notices.every((row) => row.business_name === tenant.business_name));

  const leaverFeed = await feedText(ownerA.client, null, ownerA.id);
  assert.ok(
    leaverFeed.some((item) => item.label === `You left ${tenant.business_name}.`),
    "the leaver reads their notice in the feed",
  );

  const lastLeft = await leaveBusiness(ownerB.client);
  assert.equal(lastLeft.ok, false, "the last owner cannot leave");
  if (!lastLeft.ok) {
    assert.equal(lastLeft.error.code, "CRM_LAST_OWNER");
    assert.equal(
      lastLeft.error.detail.line,
      `You are the only owner of ${tenant.business_name}. Make another owner first.`,
    );
  }
  const { data: kept } = await service
    .from("tenant_members")
    .select("role")
    .eq("tenant_id", tenant.id)
    .eq("user_id", ownerB.id);
  assert.deepEqual(kept, [{ role: "client_admin" }], "the last owner stays");
});

test("removal stores its reason in the activity log and notice, and the removed person loses access", async () => {
  const tenant = await makeTenant("remove");
  const otherTenant = await makeTenant("remove-other");
  const owner = await makeUser(tenant.id, "remove-owner", "client_admin", "Remove Owner");
  const staff = await makeUser(tenant.id, "remove-staff", "client_user", "Remove Staff");
  const otherOwner = await makeUser(
    otherTenant.id,
    "remove-other-owner",
    "client_admin",
    "Other Owner",
  );
  const contactId = await makeContact(tenant.id, `Removed Read ${stamp}`);

  const removed = await removePerson(owner.client, staff.id, "  Contract ended  ");
  assert.equal(removed.ok, true, JSON.stringify(removed));
  if (removed.ok) assert.equal(removed.data, staff.email);

  const { data: activity } = await service
    .from("activity_log")
    .select("actor_user_id, actor_name, action, target_label, reason")
    .eq("tenant_id", tenant.id)
    .eq("action", "team.removed")
    .single();
  assert.equal(activity.actor_user_id, owner.id);
  assert.equal(activity.actor_name, "Remove Owner");
  assert.equal(activity.target_label, "Remove Staff");
  assert.equal(activity.reason, "Contract ended", "the reason is saved in the activity log");

  const { data: audit } = await service
    .from("audit_log")
    .select("detail")
    .eq("tenant_id", tenant.id)
    .eq("action", "team.removed")
    .single();
  assert.equal(audit.detail.reason, "Contract ended");

  const notices = await noticesFor(tenant.id);
  assert.equal(notices.length, 2, "one notice for the removed person and one for the owner");
  const affected = notices.find((row) => row.user_id === staff.id);
  const forOwner = notices.find((row) => row.user_id === owner.id);
  assert.equal(affected?.kind, "removed");
  assert.equal(affected?.audience, "affected");
  assert.equal(affected?.reason, "Contract ended");
  assert.equal(forOwner?.kind, "removed");
  assert.equal(forOwner?.audience, "owner");
  assert.equal(forOwner?.reason, null);
  assert.ok(notices.every((row) => row.business_name === tenant.business_name));

  const staffFeed = await feedText(staff.client, null, staff.id);
  const staffNotice = staffFeed.find((item) => item.label === `You were removed from ${tenant.business_name}.`);
  assert.ok(staffNotice, "the removed person reads their notice");
  assert.match(staffNotice.detail, /Contract ended/);

  const ownerFeed = await feedText(owner.client, tenant.id, owner.id);
  assert.ok(
    ownerFeed.some(
      (item) => item.label === `A team member was removed from ${tenant.business_name}.`,
    ),
    "the owner reads the removal notice",
  );

  const otherFeed = await feedText(otherOwner.client, otherTenant.id, otherOwner.id);
  assert.equal(
    otherFeed.some((item) => item.label.includes(tenant.business_name)),
    false,
    "another business's owner gets no notice",
  );

  const goneMembers = await service
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", tenant.id)
    .eq("user_id", staff.id);
  assert.deepEqual(goneMembers.data, [], "the membership is removed");

  const hidden = await staff.client.from("contacts").select("id").eq("tenant_id", tenant.id);
  assert.equal(hidden.error, null, String(hidden.error));
  assert.equal(hidden.data.length, 0, "the removed person cannot read the business");
  assert.equal((await owner.client.from("contacts").select("id").eq("id", contactId)).data.length, 1);

  const staffTenants = await listMyTenants(staff.client);
  assert.equal(staffTenants.ok, true);
  if (staffTenants.ok) {
    assert.equal(
      staffTenants.data.some((business) => business.tenantId === tenant.id),
      false,
      "the removed person has no business to enter",
    );
  }
  const staffTeam = await listTeamPeople(staff.client);
  assert.equal(staffTeam.ok, false, "the removed person reads no team");

  const secondStaff = await makeUser(tenant.id, "remove-staff-two", "client_user", "Second Staff");
  const noReason = await removePerson(owner.client, secondStaff.id);
  assert.equal(noReason.ok, true, JSON.stringify(noReason));
  const noReasonNotice = (await noticesFor(tenant.id)).find(
    (row) => row.user_id === secondStaff.id && row.kind === "removed",
  );
  assert.equal(noReasonNotice?.reason, null, "the reason stays optional");
  const secondFeed = await feedText(secondStaff.client, null, secondStaff.id);
  assert.ok(
    secondFeed.some((item) => item.detail === `You were removed from ${tenant.business_name}. You no longer have access to this business.`),
  );
});

test("handover notices reach the affected people and never another business", async () => {
  const tenant = await makeTenant("handover");
  const otherTenant = await makeTenant("handover-other");
  const owner = await makeUser(tenant.id, "handover-owner", "client_admin", "Handover Owner");
  const staff = await makeUser(tenant.id, "handover-staff", "client_user", "Handover Staff");
  const otherOwner = await makeUser(
    otherTenant.id,
    "handover-other-owner",
    "client_admin",
    "Handover Other",
  );

  const made = await makeOwner(owner.client, staff.id);
  assert.equal(made.ok, true, JSON.stringify(made));

  const { data: members } = await service
    .from("tenant_members")
    .select("user_id, role")
    .eq("tenant_id", tenant.id);
  assert.equal(
    (members ?? []).filter((row) => row.role === "client_admin").length,
    2,
    "Make Owner adds the new Owner and keeps the current Owner",
  );

  const notices = await noticesFor(tenant.id);
  assert.equal(notices.length, 2, "the new Owner and the existing Owner each get one notice");
  const newOwnerNotice = notices.find((row) => row.user_id === staff.id);
  const oldOwnerNotice = notices.find((row) => row.user_id === owner.id);
  assert.equal(newOwnerNotice?.kind, "handover");
  assert.equal(newOwnerNotice?.audience, "affected");
  assert.equal(newOwnerNotice?.role, "client_admin");
  assert.equal(oldOwnerNotice?.kind, "handover");
  assert.equal(oldOwnerNotice?.audience, "owner");
  assert.equal(oldOwnerNotice?.role, null);

  const newFeed = await feedText(staff.client, tenant.id, staff.id);
  assert.ok(
    newFeed.some(
      (item) =>
        item.label === `You are now the Owner of ${tenant.business_name}.` &&
        item.source === "Team",
    ),
  );
  const oldFeed = await feedText(owner.client, tenant.id, owner.id);
  assert.ok(
    oldFeed.some((item) => item.label === `An Owner was added at ${tenant.business_name}.`),
  );

  const otherFeed = await feedText(otherOwner.client, otherTenant.id, otherOwner.id);
  assert.equal(
    otherFeed.some((item) => item.label.includes(tenant.business_name)),
    false,
    "another business's user never gets this notice",
  );
});
