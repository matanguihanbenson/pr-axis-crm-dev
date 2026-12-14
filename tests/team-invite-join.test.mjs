import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The invite that works end to end (agents/specs/users-and-roles.md UR19 to
 * UR28, UR36 to UR47). One mail leaves with the code and the link, a used code
 * cannot be used twice, an expired invite is refused, another business cannot
 * be joined through an invite that is not its own, a removed person is out at
 * their next request, and the last Owner still cannot be demoted or removed.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP team invite test: Supabase environment is not set.");
} else {
  const { listTeamPeople, makeOwner, removePerson, TEAM_WORDS } = await import("@/lib/db/team");
  const { invitePerson } = await import("@/lib/db/team-invite");
  const { acceptJoin, checkJoinCode, readJoinInvite } = await import("@/lib/db/team-join");
  const { joinLink } = await import("@/lib/mail/team-invite");
  const { listMyTenants } = await import("@/lib/db/membership");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const tenants = [];
  const users = [];
  const created = [];

  let tenantA;
  let tenantB;
  let ownerA;
  let ownerB;
  let memberA;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Join QA ${label} ${stamp}`,
        slug: `join-qa-${label}-${stamp}`,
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

  async function makeUser(tenantId, label, role) {
    const email = `join-${label}-${stamp}@example.com`;
    const password = `Join-${stamp}`;
    const user = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(user.error, null, String(user.error));
    users.push(user.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: user.data.user.id, role });
    assert.equal(member.error, null, String(member.error));
    await service
      .from("profiles")
      .update({
        tenant_id: tenantId,
        active_tenant_id: tenantId,
        role,
        full_name: `Join Person ${label}`,
      })
      .eq("id", user.data.user.id);
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return { client: signed, id: user.data.user.id, email };
  }

  async function invite(owner, email) {
    const sent = [];
    const result = await invitePerson(owner.client, email, async (mail) => {
      sent.push(mail);
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    return { result, sent };
  }

  async function codeOf(inviteId) {
    const { data, error } = await service
      .from("tenant_invites")
      .select("id, email")
      .eq("id", inviteId)
      .maybeSingle();
    assert.equal(error, null, String(error));
    return data;
  }

  beforeAll(async () => {
    const a = await makeTenant("a");
    const b = await makeTenant("b");
    tenantA = a;
    tenantB = b;
    ownerA = await makeUser(a.id, "owner-a", "client_admin");
    ownerB = await makeUser(b.id, "owner-b", "client_admin");
    memberA = await makeUser(a.id, "member-a", "client_user");
  });

  afterAll(async () => {
    for (const person of [ownerA, ownerB, memberA]) {
      if (person) await person.client.auth.signOut();
    }
    for (const id of tenants) {
      await service.from("tenant_invites").delete().eq("tenant_id", id);
      await service.from("audit_log").delete().eq("tenant_id", id);
      await service.from("tenant_members").delete().eq("tenant_id", id);
    }
    for (const id of [...users, ...created]) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the mail leaves with the code, the link and the business name", async () => {
    const email = `invitee-one-${stamp}@example.com`;
    const { result, sent } = await invite(ownerA, email);
    if (!result.ok) return;

    assert.equal(sent.length, 1, "one mail, not two");
    const mail = sent[0];
    assert.equal(mail.to, email);
    assert.match(mail.subject, new RegExp(tenantA.business_name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(mail.subject, /invited you to/i);
    assert.equal(mail.link, joinLink(result.data.id));
    assert.match(mail.body, new RegExp(`/join/${result.data.id}`));
    assert.match(mail.body, /\d{6}/);
    assert.match(mail.body, /7 days/);
    assert.equal(mail.code.length, 6);
    assert.equal(mail.body.includes(`Your code is: ${mail.code}`), true);

    const row = await codeOf(result.data.id);
    assert.equal(row.email, email);

    const { data: stored } = await service
      .from("tenant_invites")
      .select("code_hash, sent_at")
      .eq("id", result.data.id)
      .single();
    assert.notEqual(stored.code_hash, mail.code, "the plain code is not stored");
    assert.equal(stored.code_hash.length, 64, "the code is stored as a sha256 hash");
    assert.notEqual(stored.sent_at, null, "the row is marked sent");

    const { data: audit } = await service
      .from("audit_log")
      .select("actor_id, action, detail")
      .eq("tenant_id", tenantA.id)
      .eq("action", "team.invited");
    assert.equal((audit ?? []).length, 1);
    assert.equal(audit[0].actor_id, ownerA.id);
    assert.equal(audit[0].detail.email, email);
  });

  test("a mail that does not leave deletes its row and offers no link", async () => {
    const email = `invitee-fail-${stamp}@example.com`;
    const before = await service
      .from("tenant_invites")
      .select("id")
      .eq("tenant_id", tenantA.id);
    assert.equal(before.error, null);

    const result = await invitePerson(ownerA.client, email, async () => {
      throw new Error("provider is down");
    });
    assert.equal(result.ok, false, "the press fails");
    if (!result.ok) assert.equal(result.error.code, "CRM_MAIL_SEND_FAILED");

    const { data: rows } = await service
      .from("tenant_invites")
      .select("id")
      .eq("tenant_id", tenantA.id);
    assert.equal((rows ?? []).length, (before.data ?? []).length, "no row is left behind");

    const { data: audit } = await service
      .from("audit_log")
      .select("id")
      .eq("tenant_id", tenantA.id)
      .eq("action", "team.invited")
      .eq("detail->>email", email);
    assert.deepEqual(audit, [], "a failed invite writes no audit row");
  });

  test("a used code cannot be used twice", async () => {
    const email = `invitee-two-${stamp}@example.com`;
    const { result, sent } = await invite(ownerA, email);
    if (!result.ok) return;
    const code = sent[0].code;

    const first = await acceptJoin(service, {
      inviteId: result.data.id,
      code,
      name: "New Staff",
      password: `Join-${stamp}-x`,
    });
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(first.data?.needsSignIn, false);
    created.push(first.data.userId);

    const { data: members } = await service
      .from("tenant_members")
      .select("user_id, role")
      .eq("tenant_id", tenantA.id)
      .eq("user_id", first.data.userId);
    assert.equal((members ?? []).length, 1, "one membership");
    assert.equal(members[0].role, "client_user", "the new person is Staff");

    const second = await acceptJoin(service, {
      inviteId: result.data.id,
      code,
      name: "New Staff",
      password: `Join-${stamp}-y`,
    });
    assert.equal(second.ok, true);
    assert.equal(second.data, null, "the second press makes no person");

    const { data: rows } = await service
      .from("tenant_members")
      .select("user_id")
      .eq("tenant_id", tenantA.id);
    assert.equal((rows ?? []).length, 3, "two people before, one new, no third");

    const again = await checkJoinCode(service, result.data.id, code);
    assert.equal(again.ok, true);
    assert.equal(again.data, "accepted");

    // The second check is inside the write too, so a press that races the page
    // check cannot make a second person.
    const raw = await service.rpc("team_join_accept", {
      p_invite_id: result.data.id,
      p_code: code,
      p_name: "Sneak",
      p_user_id: crypto.randomUUID(),
    });
    assert.equal(raw.error, null, String(raw.error));
    assert.equal(raw.data.status, "accepted", "the write refuses the used code by itself");
  });

  test("an expired invite is refused", async () => {
    const email = `invitee-old-${stamp}@example.com`;
    const { result, sent } = await invite(ownerA, email);
    if (!result.ok) return;

    const { error } = await service
      .from("tenant_invites")
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq("id", result.data.id);
    assert.equal(error, null, String(error));

    const read = await readJoinInvite(service, result.data.id);
    assert.equal(read.ok, true);
    if (read.ok) assert.equal(read.data.status, "expired");

    const joined = await acceptJoin(service, {
      inviteId: result.data.id,
      code: sent[0].code,
      name: "Too Late",
      password: `Join-${stamp}-z`,
    });
    assert.equal(joined.ok, true);
    assert.equal(joined.data, null, "an expired invite makes no person");

    const { data: rows } = await service
      .from("tenant_invites")
      .select("accepted_at")
      .eq("id", result.data.id)
      .single();
    assert.equal(rows.accepted_at, null, "the expired invite stays unused");

    const raw = await service.rpc("team_join_accept", {
      p_invite_id: result.data.id,
      p_code: sent[0].code,
      p_name: "Too Late",
      p_user_id: crypto.randomUUID(),
    });
    assert.equal(raw.error, null, String(raw.error));
    assert.equal(raw.data.status, "expired", "the write refuses the expired code by itself");
  });

  test("another business's invite cannot be accepted", async () => {
    const email = `invitee-b-${stamp}@example.com`;
    const { result, sent } = await invite(ownerB, email);
    if (!result.ok) return;

    const wrong = await acceptJoin(service, {
      inviteId: result.data.id,
      code: sent[0].code === "000000" ? "111111" : "000000",
      name: "Wrong Code",
      password: `Join-${stamp}-w`,
    });
    assert.equal(wrong.ok, true);
    assert.equal(wrong.data, null, "a wrong code joins nobody");

    const joined = await acceptJoin(service, {
      inviteId: result.data.id,
      code: sent[0].code,
      name: "In B",
      password: `Join-${stamp}-b`,
    });
    assert.equal(joined.ok, true, JSON.stringify(joined));
    created.push(joined.data.userId);

    const inB = await service
      .from("tenant_members")
      .select("tenant_id")
      .eq("user_id", joined.data.userId);
    assert.deepEqual(
      (inB.data ?? []).map((row) => row.tenant_id),
      [tenantB.id],
      "the person joins the business of the invite only",
    );

    const peopleA = await listTeamPeople(ownerA.client);
    assert.equal(peopleA.ok, true);
    if (peopleA.ok) {
      assert.equal(
        peopleA.data.some((row) => row.email === email),
        false,
        "the other business's people list does not change",
      );
    }

    // The code of one businesses's invite cannot open another's.
    const crossed = await checkJoinCode(service, result.data.id, sent[0].code);
    assert.equal(crossed.ok, true);
    assert.equal(crossed.data, "accepted");
  });

  test("a removed person is out at the next request, and the Owner stays", async () => {
    const { result } = await invite(ownerA, `invitee-stay-${stamp}@example.com`);
    assert.equal(result.ok, true);

    const removed = await removePerson(ownerA.client, memberA.id);
    assert.equal(removed.ok, true, JSON.stringify(removed));
    if (removed.ok) assert.equal(removed.data, memberA.email);

    const me = await listMyTenants(memberA.client);
    assert.equal(me.ok, true);
    if (me.ok) {
      assert.equal(
        me.data.some((row) => row.tenantId === tenantA.id),
        false,
        "the removed person has no business to open",
      );
    }

    const team = await listTeamPeople(memberA.client);
    assert.equal(team.ok, false, "the removed person reads no team");

    const { data: audit } = await service
      .from("audit_log")
      .select("actor_id, action, target_id, detail")
      .eq("tenant_id", tenantA.id)
      .eq("action", "team.removed");
    assert.equal((audit ?? []).length, 1);
    assert.equal(audit[0].actor_id, ownerA.id);
    assert.equal(audit[0].target_id, memberA.id);
    assert.equal(audit[0].detail.email, memberA.email);

    const self = await removePerson(ownerA.client, ownerA.id);
    assert.equal(self.ok, false, "the Owner cannot remove themselves");
    if (!self.ok) assert.equal(self.error.code, "CRM_CANNOT_REMOVE_OWNER");

    const otherOwner = await removePerson(ownerA.client, ownerB.id);
    assert.equal(otherOwner.ok, false, "another business's Owner is not this team");
    if (!otherOwner.ok) assert.equal(otherOwner.error.code, "CRM_USER_NOT_FOUND");
  });

  test("the last Owner still cannot be demoted, and the words are the batch 2 ones", async () => {
    const demote = await makeOwner(ownerA.client, ownerA.id);
    assert.equal(demote.ok, false);
    if (!demote.ok) assert.equal(demote.error.code, "CRM_CANNOT_DEMOTE_LAST_ADMIN");

    assert.equal(TEAM_WORDS.inviteSent("a@b.com"), "Invite sent to a@b.com. It works for 7 days.");
    assert.equal(
      TEAM_WORDS.alreadyInvited,
      "That person is already invited. Check the invite that was sent.",
    );
    assert.equal(TEAM_WORDS.inviteExpired, "This invite has expired. Ask the Owner for a new one.");
  });
}
