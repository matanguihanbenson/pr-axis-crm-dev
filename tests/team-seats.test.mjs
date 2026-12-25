import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

/**
 * The Team screen numbers and pending invites (Owner request 25 Dec 2026):
 * seat count and add-on cost from the plan rules, pending rows with sent and
 * expiry dates, the role lines from lib/auth/roles.ts, the seat limit and
 * Starter states, resend and cancel for the Owner only, and the matching copy.
 */

const { buildTeamSeatsModel, pendingInviteRows } = await import("@/lib/team-seats");
const { STAFF_MONEY_OPEN_LINE, clientRoleSummaries, roleSummary } = await import(
  "@/lib/auth/roles"
);
const { TEAM_WORDS } = await import("@/lib/db/team");

const teamPeople = readFileSync("components/client/team/TeamPeople.tsx", "utf8");
const seatsCard = readFileSync("components/client/team/TeamSeatsCard.tsx", "utf8");
const rolesCard = readFileSync("components/client/team/TeamRolesCard.tsx", "utf8");
const usersPage = readFileSync("app/(client)/settings/users/page.tsx", "utf8");
const usersActions = readFileSync("app/(client)/settings/users/actions.ts", "utf8");
const rolesSource = readFileSync("lib/auth/roles.ts", "utf8");
const guides = readFileSync("lib/guides-content.ts", "utf8");

function article(slug) {
  const marker = `slug: "${slug}"`;
  const start = guides.indexOf(marker);
  assert.ok(start >= 0, `help article ${slug} is present`);
  const next = guides.indexOf("\n  {\n    topic:", start + marker.length);
  return guides.slice(start, next > start ? next : undefined);
}

function limits(staffSeats) {
  return {
    businesses: 1,
    staff_seats: staffSeats,
    contacts: 200,
    invoices_month: 5,
    find_searches_day: 3,
    find_search_rows: 10,
    custom_fields: 5,
    files_mb: 100,
    emails_month: 300,
  };
}

function features() {
  return {
    email_branding: false,
    invoice_pdf_attachment: false,
    automations: false,
    store: false,
  };
}

function planState(plan, seatLimits, used) {
  const starter = { limits: limits(seatLimits.starter), features: features() };
  const growth = { limits: limits(seatLimits.crm_system), features: features() };
  const agency = { limits: limits(seatLimits.full_automate), features: features() };
  const plans = { starter, crm_system: growth, full_automate: agency };
  return {
    plan,
    limits: plans[plan].limits,
    features: plans[plan].features,
    plans,
    usage: {
      businesses: 1,
      business_slots: 0,
      staff_seats: used,
      contacts: 0,
      invoices_month: 0,
      find_searches_day: 0,
      find_search_rows: 0,
      custom_fields: { person: 0, deal: 0, company: 0 },
      files_bytes: 0,
      emails_month: 0,
    },
  };
}

const seats = { starter: 1, crm_system: 3, full_automate: 10 };
const catalog = {
  slotOnceCents: 2500,
  slotMonthlyCents: 1500,
  slotOncePhpCentavos: 145000,
  slotMonthlyPhpCentavos: 85000,
  plans: {},
};

test("seat numbers on a known plan come from the plan state and add-on price rules", () => {
  const model = buildTeamSeatsModel(planState("crm_system", seats, 2), catalog);
  assert.equal(model.planLabel, "Growth");
  assert.equal(model.includedText, "3 staff seats");
  assert.equal(model.usedText, "2");
  assert.equal(model.extraLine, "One more team seat: $15 a month and $25 once.");
  assert.equal(model.limitLine, null);
  assert.equal(model.starterLine, null);
  assert.equal(model.canAddSeat, true);

  const missingPrice = buildTeamSeatsModel(planState("crm_system", seats, 2), null);
  assert.equal(missingPrice.extraLine, "The price for one more team seat is not set.");
});

test("the seat limit message appears when all seats are in use", () => {
  const model = buildTeamSeatsModel(planState("crm_system", seats, 3), catalog);
  assert.equal(model.canAddSeat, false);
  assert.equal(
    model.limitLine,
    "You have used all 3 staff seats on Growth; upgrade to Agency for 10 staff seats.",
  );
});

test("Starter shows that team seats for staff are not included", () => {
  const model = buildTeamSeatsModel(planState("starter", seats, 1), catalog);
  assert.equal(model.includedText, "1 staff seat");
  assert.equal(model.usedText, "1");
  assert.equal(
    model.starterLine,
    "Starter includes 1 staff seat for the owner only. Team seats for staff are not included.",
  );
  assert.equal(model.extraLine, null, "Starter has no add-on seat price to offer");
  assert.equal(model.canAddSeat, false);
  assert.equal(
    model.limitLine,
    "You have used all 1 staff seat on Starter; upgrade to Growth for 3 staff seats.",
  );
});

test("pending invites carry the role, sent date and expiry, including an expired row", () => {
  const invites = [
    {
      id: "invite-1",
      email: "new@example.com",
      role: "client_user",
      sentAt: "2026-12-18T10:00:00.000Z",
      expiresAt: "2026-12-25T10:00:00.000Z",
    },
  ];

  const open = pendingInviteRows(invites, "UTC", "2026-12-20T00:00:00.000Z");
  assert.equal(open.length, 1);
  assert.equal(open[0].roleLabel, "Staff");
  assert.equal(open[0].sentLine, "Sent 18 Dec 2026");
  assert.equal(open[0].expiryLine, "Expires 25 Dec 2026");
  assert.equal(open[0].expired, false);

  const expired = pendingInviteRows(invites, "UTC", "2026-12-25T10:00:00.000Z");
  assert.equal(expired[0].expired, true);
  assert.equal(expired[0].expiryLine, "Expired 25 Dec 2026");
});

test("the role lines come from the roles file and the staff money rule stays open", () => {
  const staff = roleSummary("client_user");
  assert.equal(staff.label, "Staff");
  assert.match(staff.line, /Can add and edit contacts and send messages\./);
  assert.match(staff.line, /Cannot change settings or export data\./);
  assert.equal(
    staff.moneyLine,
    "The amount is hidden for staff roles until the owner decides.",
  );
  assert.equal(staff.moneyLine, STAFF_MONEY_OPEN_LINE);

  const owner = roleSummary("client_admin");
  assert.equal(owner.label, "Owner");
  assert.match(owner.line, /Sees every person, workload and money totals\./);
  assert.match(owner.line, /Can add and edit contacts, send messages, change settings and export data\./);
  assert.match(owner.line, /Can manage the team\./);
  assert.equal(owner.moneyLine, null);

  assert.deepEqual(
    clientRoleSummaries().map((entry) => entry.label),
    ["Owner", "Staff"],
  );
  assert.match(rolesSource, /D-553/);
  assert.match(rolesSource, /The amount is hidden for staff roles until the owner decides\./);
});

test("the Team screen wires the seat card, pending list, optimistic actions and owner guards", () => {
  assert.match(usersPage, /includeExpired: true/);
  assert.match(usersPage, /<TeamSeatsCard model=\{seatModel\} \/>/);
  assert.match(usersPage, /<TeamRolesCard \/>/);
  assert.match(usersPage, /buildTeamSeatsModel\(planState\.data, catalog\)/);
  assert.match(usersPage, /canInvite=\{seatModel\?\.canAddSeat \?\? false\}/);
  assert.match(seatsCard, /TEAM_SEAT_WORDS\.includedLabel/);
  assert.match(seatsCard, /TEAM_SEAT_WORDS\.inUseLabel/);
  assert.match(seatsCard, /model\.limitLine/);
  assert.match(rolesCard, /clientRoleSummaries\(\)/);

  assert.match(usersActions, /planLimitRefusal\(supabase, tenantId, "staff_seats"\)/);
  assert.match(usersActions, /export async function resendInviteAction/);
  assert.match(usersActions, /export async function cancelInviteAction/);
  assert.match(usersActions, /scope: "team-invite-resend"/);
  assert.match(usersActions, /scope: "team-invite-cancel"/);
  assert.match(usersActions, /prepared\.expired/);
  assert.match(usersActions, /session\.data\.role !== "client_admin"/);

  // Resend: the row changes at once, the spinner names the job, success waits
  // for the server, and a refusal restores the earlier rows with a plain line.
  assert.match(
    teamPeople,
    /type: "loading",\s*title: TEAM_WORDS\.resendLoading\(invite\.email\)/,
  );
  assert.ok(
    teamPeople.indexOf("setLocalInvites((current) =>\n      current.map((item) => (item.id === invite.id ? optimistic : item)),") <
      teamPeople.indexOf("await resendInviteAction({ inviteId: invite.id })"),
    "the resent dates show before the server answers",
  );
  assert.ok(
    teamPeople.indexOf("toast.success(TEAM_WORDS.resendDone(invite.email))") >
      teamPeople.indexOf("await resendInviteAction({ inviteId: invite.id })"),
    "the resend success waits for the server",
  );
  assert.ok(
    teamPeople.indexOf("setLocalInvites(previous)") >
      teamPeople.indexOf("await resendInviteAction({ inviteId: invite.id })"),
    "a failed resend rolls back after the server refuses",
  );
  assert.match(teamPeople, /setInviteActionError\(result\.error\)/);
  assert.match(teamPeople, /role="alert"/);

  // Cancel: the row goes at once, the spinner names the job, success waits for
  // the server, and a refusal puts the row back with a plain line.
  assert.match(
    teamPeople,
    /type: "loading",\s*title: TEAM_WORDS\.cancelLoading\(invite\.email\)/,
  );
  assert.ok(
    teamPeople.indexOf("setLocalInvites((current) => current.filter((item) => item.id !== invite.id))") <
      teamPeople.indexOf("await cancelInviteAction({ inviteId: invite.id })"),
    "the cancelled row disappears before the server answers",
  );
  assert.ok(
    teamPeople.indexOf("toast.success(TEAM_WORDS.cancelDone(invite.email))") >
      teamPeople.indexOf("await cancelInviteAction({ inviteId: invite.id })"),
    "the cancel success waits for the server",
  );
  assert.ok(
    teamPeople.lastIndexOf("setLocalInvites(previous)") >
      teamPeople.indexOf("await cancelInviteAction({ inviteId: invite.id })"),
    "a failed cancel rolls back after the server refuses",
  );

  // The pending card and both presses are inside the owner-only rendering.
  assert.match(teamPeople, /canManage \? \(\s*<Card>/);
  assert.match(teamPeople, /\{canManage \? \(\s*<Card>/);
  assert.match(teamPeople, /TEAM_WORDS\.pendingTitle/);
  assert.match(teamPeople, /TEAM_WORDS\.pendingEmpty/);
  assert.match(teamPeople, /TEAM_WORDS\.noStaffYet/);
  assert.match(teamPeople, /TEAM_WORDS\.cancelInvite/);
  assert.match(teamPeople, /disabled=\{pending \|\| !canInvite\}/);
});

test("the Team copy and help article name the new parts without stale lines", () => {
  assert.equal(TEAM_WORDS.pendingTitle, "Pending invites");
  assert.equal(TEAM_WORDS.pendingEmpty, "No pending invites.");
  assert.equal(
    TEAM_WORDS.noStaffYet,
    "No staff yet. Invite someone to give them access.",
  );
  assert.equal(TEAM_WORDS.resend, "Resend");
  assert.equal(TEAM_WORDS.cancelInvite, "Cancel invite");
  assert.equal(
    TEAM_WORDS.resendLoading("new@example.com"),
    "Resending the invite to new@example.com...",
  );
  assert.equal(
    TEAM_WORDS.resendDone("new@example.com"),
    "Invite sent again to new@example.com. It works for 7 days.",
  );
  assert.equal(
    TEAM_WORDS.cancelLoading("new@example.com"),
    "Cancelling the invite to new@example.com...",
  );
  assert.equal(
    TEAM_WORDS.cancelDone("new@example.com"),
    "The invite to new@example.com was cancelled.",
  );

  const team = article("team");
  for (const phrase of [
    "Pending invites",
    "Resend",
    "Cancel invite",
    "Team seats",
    "Seats included",
    "Seats in use",
    "Starter includes 1 staff seat for the owner only. Team seats for staff are not included.",
    "The amount is hidden for staff roles until the owner decides.",
    "No staff yet. Invite someone to give them access.",
    "Expired",
  ]) {
    assert.ok(team.includes(phrase), `help article names ${phrase}`);
  }
  assert.doesNotMatch(team, /Invited, not accepted yet/);
  assert.doesNotMatch(guides, /Invited, not accepted yet/);
});

// The database proof runs only when the dev stack is configured.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP team seat database test: Supabase environment is not set.");
} else {
  const { createClient } = await import("@supabase/supabase-js");
  const { listTenantInvites } = await import("@/lib/db/tenant-invites");
  const { invitePerson, resendInvite } = await import("@/lib/db/team-invite");
  const { cancelInvite } = await import("@/lib/db/team");
  const { checkJoinCode } = await import("@/lib/db/team-join");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let ownerA;
  let memberA;
  let ownerB;

  async function makeTenant(label, plan) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Seat QA ${label} ${stamp}`,
        slug: `seat-qa-${label}-${stamp}`,
        status: "active",
        plan,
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
    const email = `seat-${label}-${stamp}@example.com`;
    const password = `Seat-${stamp}`;
    const created = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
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
        full_name: `Seat Person ${label} ${stamp}`,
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

  async function readInvite(inviteId) {
    const { data, error } = await service
      .from("tenant_invites")
      .select("id, tenant_id, email, role, code_hash, expires_at, sent_at, accepted_at, invited_by, failed_attempts, locked_until")
      .eq("id", inviteId)
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a", "full_automate");
    tenantB = await makeTenant("b", "full_automate");
    ownerA = await makeUser(tenantA, "owner-a", "client_admin");
    memberA = await makeUser(tenantA, "member-a", "client_user");
    ownerB = await makeUser(tenantB, "owner-b", "client_admin");
  });

  afterAll(async () => {
    for (const person of [ownerA, memberA, ownerB]) {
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

  test("pending list keeps an expired invite when asked and reads role and sent time", async () => {
    const sent = [];
    const email = `expired-${stamp}@example.com`;
    const created = await invitePerson(ownerA.client, email, async (mail) => {
      sent.push(mail);
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    if (!created.ok) return;
    const past = new Date(Date.now() - 60_000).toISOString();
    const { error } = await service
      .from("tenant_invites")
      .update({ expires_at: past })
      .eq("id", created.data.id);
    assert.equal(error, null, String(error));

    const openOnly = await listTenantInvites(ownerA.client, tenantA);
    assert.equal(openOnly.ok, true, JSON.stringify(openOnly));
    if (openOnly.ok) {
      assert.equal(openOnly.data.some((row) => row.id === created.data.id), false);
    }

    const withExpired = await listTenantInvites(ownerA.client, tenantA, {
      includeExpired: true,
    });
    assert.equal(withExpired.ok, true, JSON.stringify(withExpired));
    if (!withExpired.ok) return;
    const row = withExpired.data.find((entry) => entry.id === created.data.id);
    assert.ok(row, "the expired invite is listed");
    assert.equal(row.email, email);
    assert.equal(row.role, "client_user");
    assert.equal(new Date(row.expires_at).getTime(), new Date(past).getTime());
    assert.ok(row.sent_at, "the sent time is present");
    assert.equal(row.created_at != null, true);
  });

  test("resend keeps the old invite on failure and is refused for Staff", async () => {
    const sent = [];
    const email = `resend-${stamp}@example.com`;
    const created = await invitePerson(ownerA.client, email, async (mail) => {
      sent.push(mail);
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    if (!created.ok) return;
    const inviteId = created.data.id;
    const oldCode = sent[0].code;
    const { error } = await service
      .from("tenant_invites")
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", inviteId);
    assert.equal(error, null, String(error));
    const before = await readInvite(inviteId);

    let memberMails = 0;
    const memberTry = await resendInvite(memberA.client, inviteId, async () => {
      memberMails += 1;
    });
    assert.equal(memberTry.ok, false, "Staff cannot resend");
    if (!memberTry.ok) assert.equal(memberTry.error.code, "CRM_UNAUTHORIZED");
    assert.equal(memberMails, 0, "no mail leaves for a refused resend");
    assert.deepEqual(await readInvite(inviteId), before, "the row is unchanged");

    let ownerMails = 0;
    const failed = await resendInvite(ownerA.client, inviteId, async () => {
      ownerMails += 1;
      throw new Error("mail provider is down");
    });
    assert.equal(ownerMails, 1);
    assert.equal(failed.ok, false, "a failed send is not success");
    if (!failed.ok) assert.equal(failed.error.code, "CRM_MAIL_SEND_FAILED");
    const afterFailure = await readInvite(inviteId);
    assert.equal(afterFailure.code_hash, before.code_hash, "the old code still works");
    assert.equal(afterFailure.expires_at, before.expires_at, "the old window stays");
    assert.equal(afterFailure.sent_at, before.sent_at);

    const resent = [];
    const success = await resendInvite(ownerA.client, inviteId, async (mail) => {
      resent.push(mail);
    });
    assert.equal(success.ok, true, JSON.stringify(success));
    if (!success.ok) return;
    assert.equal(resent.length, 1);
    assert.equal(resent[0].to, email);
    assert.equal(success.data.id, inviteId);
    assert.equal(success.data.email, email);
    assert.equal(success.data.role, "client_user");
    assert.match(success.data.sentAt, /^\d{4}-\d{2}-\d{2}T/);

    const after = await readInvite(inviteId);
    assert.equal(after.email, email);
    assert.notEqual(after.code_hash, before.code_hash, "a new code replaces the old hash");
    assert.equal(new Date(after.expires_at).getTime() > Date.now(), true, "the window is open again");
    assert.equal(after.sent_at != null, true);
    assert.equal(after.failed_attempts, 0);
    assert.equal(after.locked_until, null);

    const oldCheck = await checkJoinCode(service, inviteId, oldCode);
    assert.equal(oldCheck.ok, true);
    if (oldCheck.ok) assert.equal(oldCheck.data, "wrong", "the old code stops working");
    const newCheck = await checkJoinCode(service, inviteId, resent[0].code);
    assert.equal(newCheck.ok, true);
    if (newCheck.ok) assert.equal(newCheck.data, "ok", "the new code works");

    const { data: audit } = await service
      .from("audit_log")
      .select("actor_id, action, detail")
      .eq("tenant_id", tenantA)
      .eq("action", "team.invite_resent");
    assert.equal((audit ?? []).length, 1);
    assert.equal(audit[0].actor_id, ownerA.id);
    assert.equal(audit[0].detail.email, email);
  });

  test("cancel is refused for Staff and for another business, and removes the row for the Owner", async () => {
    const sent = [];
    const email = `cancel-${stamp}@example.com`;
    const created = await invitePerson(ownerA.client, email, async (mail) => {
      sent.push(mail);
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    if (!created.ok) return;
    const inviteId = created.data.id;

    const memberTry = await cancelInvite(memberA.client, inviteId);
    assert.equal(memberTry.ok, false, "Staff cannot cancel");
    if (!memberTry.ok) assert.equal(memberTry.error.code, "CRM_UNAUTHORIZED");
    await readInvite(inviteId);

    const otherTry = await cancelInvite(ownerB.client, inviteId);
    assert.equal(otherTry.ok, false, "another business cannot cancel this invite");
    if (!otherTry.ok) assert.equal(otherTry.error.code, "CRM_USER_NOT_FOUND");
    await readInvite(inviteId);

    const cancelled = await cancelInvite(ownerA.client, inviteId);
    assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
    if (!cancelled.ok) return;
    assert.equal(cancelled.data, email);

    const { data: rows, error } = await service
      .from("tenant_invites")
      .select("id")
      .eq("id", inviteId);
    assert.equal(error, null, String(error));
    assert.deepEqual(rows, [], "the row is gone and the link stops working");

    const { data: audit } = await service
      .from("audit_log")
      .select("actor_id, action, detail")
      .eq("tenant_id", tenantA)
      .eq("action", "team.invite_cancelled")
      .eq("detail->>email", email);
    assert.equal((audit ?? []).length, 1);
    assert.equal(audit[0].actor_id, ownerA.id);
  });
}
