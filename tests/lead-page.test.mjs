import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * T-048, the lead page rules.
 *
 * The page reads one lead: the person, the card and the source name. A lead
 * with no date reads "No date" in the muted tone, never as a warning. The state
 * card carries the Later, Lost and Won facts. The tabs are Overview, Activity
 * and Bookings, and Bookings shows only when the booking page is on. A note is
 * saved on the lead, and the page never reads another tenant's lead.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP lead page test: Supabase environment is not set.");
} else {
  const { createLead } = await import("@/lib/db/contacts");
  const { getLead, saveLeadNote, LEAD_NOTE_MAX } = await import("@/lib/db/leads");
  const { leadDueLabel, leadStateFacts, leadStateLabel, leadTabs, leadWonLine } = await import(
    "@/lib/leads"
  );

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const password = `LeadPage-${stamp}`;
  const tenants = [];
  const users = [];

  async function createTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Lead Page ${label} ${stamp}`,
        slug: `lead-page-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "UTC",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function createOwner(tenantId) {
    const email = `lead-page-${tenantId}@example.com`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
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

    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return signed;
  }

  let tenant;
  let client;
  let otherTenant;
  let otherClient;

  let sequence = 0;
  async function makeLead(label) {
    sequence += 1;
    const created = await createLead(client, tenant, {
      name: `Page Lead ${label} ${stamp}`,
      phone: `+1666${String(stamp).slice(-6)}${String(sequence).padStart(2, "0")}`,
      email: `lead-page-${label}-${stamp}@example.com`,
      source: "manual",
    });
    if (!created.ok || !created.data.created) {
      throw new Error(created.ok ? "duplicate" : created.error.message);
    }
    return created.data.contact;
  }

  beforeAll(async () => {
    tenant = await createTenant("a");
    otherTenant = await createTenant("b");
    client = await createOwner(tenant);
    otherClient = await createOwner(otherTenant);
  });

  afterAll(async () => {
    if (client) await client.auth.signOut();
    if (otherClient) await otherClient.auth.signOut();
    for (const tenantId of tenants) {
      await service.from("audit_log").delete().eq("tenant_id", tenantId);
    }
    for (const userId of users) {
      await service.auth.admin.deleteUser(userId);
    }
    for (const tenantId of tenants) {
      await service.from("tenants").delete().eq("id", tenantId);
    }
  });

  test("the lead page reads the person, the card and the source name", async () => {
    const lead = await makeLead("read");
    const detail = await getLead(client, tenant, lead.id);
    assert.equal(detail.ok, true, String(detail.error));
    const row = detail.ok ? detail.data : null;
    assert.ok(row, "the lead reads");
    assert.equal(row.id, lead.id);
    assert.equal(row.name, lead.name);
    assert.equal(row.next_action, "Review this lead");
    assert.equal(row.action_due, null);
    assert.ok(row.stage_name, "the card carries its stage name");
    assert.equal(row.source, "manual");
  });

  test("a lead with no date reads No date in the muted tone", () => {
    assert.deepEqual(leadDueLabel(null, "2026-12-10", ""), { text: "No date", tone: "muted" });
    assert.deepEqual(leadDueLabel("2026-12-09", "2026-12-10", "9 Dec"), {
      text: "Overdue",
      tone: "danger",
    });
    assert.deepEqual(leadDueLabel("2026-12-10", "2026-12-10", "10 Dec"), {
      text: "10 Dec",
      tone: "muted",
    });
  });

  test("the state card carries the Later, Lost and Won facts", () => {
    assert.equal(leadStateLabel("lead"), "Open");
    assert.equal(leadStateLabel("later"), "Later");
    assert.equal(leadStateLabel("won"), "Won");
    assert.equal(leadStateLabel("lost"), "Lost");

    assert.deepEqual(
      leadStateFacts({
        lifecycle: "later",
        later_until: "2026-12-18",
        lost_at: null,
        lost_reason: null,
        won_at: null,
        created_at: "2026-12-01T00:00:00Z",
      }),
      [["Revisit date", "Dec 18, 2026"]],
    );
    assert.deepEqual(
      leadStateFacts({
        lifecycle: "lost",
        later_until: null,
        lost_at: "2026-12-09T00:00:00Z",
        lost_reason: "Price",
        won_at: null,
        created_at: "2026-12-01T00:00:00Z",
      }),
      [
        ["Reason", "Price"],
        ["Lost on", "Dec 9, 2026"],
      ],
    );
    assert.deepEqual(
      leadStateFacts({
        lifecycle: "lead",
        later_until: null,
        lost_at: null,
        lost_reason: null,
        won_at: null,
        created_at: "2026-12-01T00:00:00Z",
      }),
      [],
    );
    assert.equal(
      leadWonLine("2026-12-10T00:00:00Z", "UTC", new Date("2026-12-11T00:00:00Z")),
      "Won on Dec 10. Added to Contacts on Dec 10.",
    );
  });

  test("the tabs keep Bookings only when the booking page is on", () => {
    assert.deepEqual(
      leadTabs(true).map((tab) => tab.label),
      ["Overview", "Activity", "Bookings"],
    );
    assert.deepEqual(
      leadTabs(false).map((tab) => tab.label),
      ["Overview", "Activity"],
    );
  });

  test("Save note stores the note on the lead and refuses a note over the limit", async () => {
    const lead = await makeLead("note");
    const saved = await saveLeadNote(client, tenant, lead.id, "  Wants a quote for the patio.  ");
    assert.equal(saved.ok, true, String(saved.error));
    assert.equal(saved.ok ? saved.data : "", "Wants a quote for the patio.");

    const detail = await getLead(client, tenant, lead.id);
    assert.equal(detail.ok && detail.data?.notes, "Wants a quote for the patio.");

    const long = await saveLeadNote(client, tenant, lead.id, "x".repeat(LEAD_NOTE_MAX + 1));
    assert.equal(long.ok, false);
    assert.equal(long.ok ? "" : long.error.code, "CRM_VALIDATION_FAILED");

    const cleared = await saveLeadNote(client, tenant, lead.id, "");
    assert.equal(cleared.ok, true, String(cleared.error));
    assert.equal(cleared.ok ? cleared.data : "uncleared", null);
  });

  test("the lead page does not read another tenant's lead", async () => {
    const lead = await makeLead("isolation");
    const foreign = await getLead(otherClient, otherTenant, lead.id);
    assert.equal(foreign.ok, true, String(foreign.error));
    assert.equal(foreign.ok ? foreign.data : "unread", null);

    const write = await saveLeadNote(otherClient, otherTenant, lead.id, "not yours");
    assert.equal(write.ok, false, "a foreign note is refused");
  });
}
