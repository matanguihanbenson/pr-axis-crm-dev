import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The team screen (agents/specs/users-and-roles.md, batch 1). The Owner reads
 * the people of their own business only, a Member is refused every call, the
 * last Owner cannot be demoted, a promotion writes the new Owner before the old
 * one and leaves one audit row, and an invite is one pending row that cannot be
 * pressed twice.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP team test: Supabase environment is not set.");
} else {
  const { listTeamPeople, makeOwner, roleWord, teamCountSentence } = await import("@/lib/db/team");
  const { invitePerson } = await import("@/lib/db/team-invite");

  /** The sender is a stub: the proof reads the mail and sends nothing. */
  const sent = [];
  const send = async (mail) => {
    sent.push(mail);
  };
  const { listTenantInvites } = await import("@/lib/db/tenant-invites");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const tenants = [];
  const users = [];

  let tenantA;
  let tenantB;
  let tenantC;
  let ownerA;
  let memberA;
  let ownerB;
  let ownerC;
  let memberC;
  let memberAId;
  let ownerAId;
  let ownerCId;
  let memberCId;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Team QA ${label} ${stamp}`,
        slug: `team-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        currency_code: "USD",
        timezone: "UTC",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label, role) {
    const email = `team-${label}-${stamp}@example.com`;
    const password = `Team-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({
        tenant_id: tenantId,
        active_tenant_id: tenantId,
        role,
        full_name: `Person ${label} ${stamp}`,
      })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return { client: signed, id: created.data.user.id, email };
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    tenantC = await makeTenant("c");
    ownerA = await makeUser(tenantA, "owner-a", "client_admin");
    memberA = await makeUser(tenantA, "member-a", "client_user");
    ownerB = await makeUser(tenantB, "owner-b", "client_admin");
    ownerC = await makeUser(tenantC, "owner-c", "client_admin");
    memberC = await makeUser(tenantC, "member-c", "client_user");
    ownerAId = ownerA.id;
    memberAId = memberA.id;
    ownerCId = ownerC.id;
    memberCId = memberC.id;
  });

  afterAll(async () => {
    for (const person of [ownerA, memberA, ownerB, ownerC, memberC]) {
      if (person) await person.client.auth.signOut();
    }
    for (const id of tenants) {
      await service.from("tenant_invites").delete().eq("tenant_id", id);
      await service.from("audit_log").delete().eq("tenant_id", id);
      await service.from("tenant_members").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the Owner reads the people of their own business only", async () => {
    const result = await listTeamPeople(ownerA.client);
    assert.equal(result.ok, true, JSON.stringify(result));
    if (!result.ok) return;
    assert.deepEqual(
      result.data.map((row) => row.email).sort(),
      [ownerA.email, memberA.email].sort(),
    );
    assert.equal(
      result.data.some((row) => row.email === ownerB.email),
      false,
      "the other business's Owner is not read",
    );
    assert.deepEqual(
      result.data.map((row) => row.role).sort(),
      ["client_admin", "client_user"],
    );
  });

  test("a Member is refused the people list, a role change and an invite", async () => {
    const list = await listTeamPeople(memberA.client);
    assert.equal(list.ok, false, "a Member reads no team");
    if (!list.ok) assert.equal(list.error.code, "CRM_UNAUTHORIZED");

    const change = await makeOwner(memberA.client, memberAId);
    assert.equal(change.ok, false, "a Member changes no role");
    if (!change.ok) assert.equal(change.error.code, "CRM_UNAUTHORIZED");

    const invite = await invitePerson(memberA.client, `sneak-${stamp}@example.com`, send);
    assert.equal(invite.ok, false, "a Member writes no invite");
    if (!invite.ok) assert.equal(invite.error.code, "CRM_UNAUTHORIZED");

    const { data: rows } = await service
      .from("tenant_invites")
      .select("id")
      .eq("tenant_id", tenantA);
    assert.deepEqual(rows, [], "the refused press wrote no row");
  });

  test("the last Owner cannot be demoted", async () => {
    const result = await makeOwner(ownerC.client, ownerCId);
    assert.equal(result.ok, false, "an Owner cannot demote themselves");
    if (!result.ok) assert.equal(result.error.code, "CRM_CANNOT_DEMOTE_LAST_ADMIN");

    const { data: rows } = await service
      .from("tenant_members")
      .select("user_id, role")
      .eq("tenant_id", tenantC);
    const byId = Object.fromEntries((rows ?? []).map((row) => [row.user_id, row.role]));
    assert.equal(byId[ownerCId], "client_admin", "the Owner keeps the role");
    assert.equal(byId[memberCId], "client_user", "the other person keeps theirs");

    const { data: audit } = await service
      .from("audit_log")
      .select("id")
      .eq("tenant_id", tenantC)
      .eq("action", "team.role_changed");
    assert.deepEqual(audit, [], "a refused change writes no audit row");
  });

  test("a promotion writes the new Owner first, the old Owner second, and one audit row", async () => {
    const result = await makeOwner(ownerC.client, memberCId);
    assert.equal(result.ok, true, JSON.stringify(result));
    if (!result.ok) return;
    assert.equal(result.data, memberC.email);

    const { data: rows } = await service
      .from("tenant_members")
      .select("user_id, role")
      .eq("tenant_id", tenantC);
    const byId = Object.fromEntries((rows ?? []).map((row) => [row.user_id, row.role]));
    assert.equal(byId[memberCId], "client_admin", "the new Owner is set");
    assert.equal(byId[ownerCId], "client_user", "the old Owner is demoted");
    assert.equal(
      Object.values(byId).filter((role) => role === "client_admin").length,
      1,
      "one Owner, not two",
    );

    const { data: audit } = await service
      .from("audit_log")
      .select("actor_id, action, target_id, detail")
      .eq("tenant_id", tenantC)
      .eq("action", "team.role_changed");
    assert.equal((audit ?? []).length, 1, "one audit row for one change");
    assert.equal(audit[0].actor_id, ownerCId, "the actor is the signed-in person");
    assert.equal(audit[0].target_id, memberCId);
    assert.equal(audit[0].detail.email, memberC.email);
    assert.equal(audit[0].detail.old_role, "client_user");
    assert.equal(audit[0].detail.new_role, "client_admin");

    // The old Owner is a Member now, and every call is refused on the next one.
    const after = await listTeamPeople(ownerC.client);
    assert.equal(after.ok, false, "the demoted person reads no team at once");
    const nowOwner = await listTeamPeople(memberC.client);
    assert.equal(nowOwner.ok, true, "the new Owner reads the team at once");
  });

  test("an invite is one pending row and cannot be pressed twice", async () => {
    const email = `invited-${stamp}@example.com`;
    const first = await invitePerson(ownerA.client, email, send);
    assert.equal(first.ok, true, JSON.stringify(first));

    const second = await invitePerson(ownerA.client, email.toUpperCase(), send);
    assert.equal(second.ok, false, "a second press for the same email is refused");
    if (!second.ok) assert.equal(second.error.code, "CRM_INVITE_ALREADY_OPEN");

    const again = await invitePerson(ownerA.client, memberA.email, send);
    assert.equal(again.ok, false, "a person already in the team is not invited");

    const { data: rows } = await service
      .from("tenant_invites")
      .select("id, email, role, accepted_at, invited_by")
      .eq("tenant_id", tenantA);
    assert.equal((rows ?? []).length, 1, "one row, and the refused presses wrote none");
    assert.equal(rows[0].email, email);
    assert.equal(rows[0].role, "client_user");
    assert.equal(rows[0].accepted_at, null);
    assert.equal(rows[0].invited_by, ownerAId);

    const pending = await listTenantInvites(ownerA.client, tenantA);
    assert.equal(pending.ok, true, JSON.stringify(pending));
    if (!pending.ok) return;
    assert.deepEqual(
      pending.data.map((row) => row.email),
      [email],
    );
  });

  test("the invite writes one audit row whose actor is the signed-in person", async () => {
    const { data: audit } = await service
      .from("audit_log")
      .select("actor_id, action, target_type, detail")
      .eq("tenant_id", tenantA)
      .eq("action", "team.invited");
    assert.equal((audit ?? []).length, 1);
    assert.equal(audit[0].actor_id, ownerAId);
    assert.equal(audit[0].target_type, "tenant_invite");
    assert.equal(audit[0].detail.email, `invited-${stamp}@example.com`);
  });

  test("the words the screen prints", () => {
    assert.equal(roleWord("client_admin"), "Owner");
    assert.equal(roleWord("client_user"), "Staff");
    assert.equal(
      teamCountSentence(2),
      "Only two people can sign in to your business. Invite the rest of your team.",
    );
    assert.equal(
      teamCountSentence(1),
      "Only one person can sign in to your business. Invite the rest of your team.",
    );
  });
}
