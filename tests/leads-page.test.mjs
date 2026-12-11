import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * T-047, the Leads page rules (D-346).
 *
 * A lead with no date is stored and shows in its own muted group, out of the
 * attention count. The attention count holds only leads due today or earlier.
 * Search finds a lead with or without a date. A Later lead with no date is
 * refused.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP leads page test: Supabase environment is not set.");
} else {
  const { createLead } = await import("@/lib/db/contacts");
  const { countLeadsNeedingAttention, leadTabCounts, listLeads } = await import("@/lib/db/leads");
  const { leadGroupKey, LEAD_GROUP_ORDER } = await import("@/lib/leads");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const password = `LeadsPage-${stamp}`;
  const today = new Date().toISOString().slice(0, 10);
  const plus = (days) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const tenants = [];
  const users = [];
  let client;
  let tenant;

  async function createTenant() {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Leads Page QA ${stamp}`,
        slug: `leads-page-qa-${stamp}`,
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
    const email = `leads-page-${stamp}@example.com`;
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

  let sequence = 0;
  async function makeLead(label) {
    sequence += 1;
    const created = await createLead(client, tenant, {
      name: `Page Lead ${label} ${sequence}`,
      phone: `+1555${String(stamp).slice(-6)}${String(sequence).padStart(2, "0")}`,
      email: `page-${stamp}-${sequence}@example.com`,
      source: "manual",
    });
    if (!created.ok || !created.data.created) {
      throw new Error(created.ok ? "duplicate" : created.error.message);
    }
    return created.data.contact;
  }

  async function setDue(contactId, due) {
    const { error } = await service
      .from("opportunities")
      .update({ action_due: due })
      .eq("contact_id", contactId);
    assert.equal(error, null, String(error));
  }

  beforeAll(async () => {
    tenant = await createTenant();
    client = await createOwner(tenant);
  });

  afterAll(async () => {
    if (client) await client.auth.signOut();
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

  test("the attention count holds only leads due today or earlier", async () => {
    const start = await countLeadsNeedingAttention(service, tenant, today);
    assert.equal(start.ok, true, String(start.error));
    const before = start.ok ? start.data : -1;
    const overdue = await makeLead("overdue");
    const dueToday = await makeLead("today");
    const future = await makeLead("future");
    const noDate = await makeLead("none");
    await setDue(overdue.id, plus(-2));
    await setDue(dueToday.id, today);
    await setDue(future.id, plus(5));
    await setDue(noDate.id, null);

    const count = await countLeadsNeedingAttention(service, tenant, today);
    assert.equal(count.ok, true, String(count.error));
    assert.equal(count.ok ? count.data : -1, before + 2, "overdue and today only");
  });

  test("a lead with no date is in its own group and out of attention", async () => {
    const noDate = await makeLead("group-none");
    await setDue(noDate.id, null);

    const rows = await listLeads(client, tenant, {
      tab: "open",
      today,
      limit: 50,
      offset: 0,
    });
    assert.equal(rows.ok, true, String(rows.error));
    const row = rows.ok ? rows.data.rows.find((entry) => entry.id === noDate.id) : undefined;
    assert.ok(row, "the lead is listed");
    assert.equal(leadGroupKey(row.action_due, today), "none");

    const attention = await countLeadsNeedingAttention(service, tenant, today);
    assert.equal(attention.ok ? attention.data : -1, 2, "the no-date lead adds nothing");
  });

  test("the groups read in the agreed order", () => {
    assert.deepEqual(LEAD_GROUP_ORDER, ["attention", "none", "week", "later"]);
    assert.equal(leadGroupKey(null, today), "none");
    assert.equal(leadGroupKey(today, today), "attention");
    assert.equal(leadGroupKey(plus(-1), today), "attention");
    assert.equal(leadGroupKey(plus(3), today), "week");
    assert.equal(leadGroupKey(plus(30), today), "later");
  });

  test("search finds a lead with a date and a lead with no date", async () => {
    const withDate = await makeLead("search-date");
    const withoutDate = await makeLead("search-none");
    await setDue(withDate.id, plus(2));
    await setDue(withoutDate.id, null);

    const byDate = await listLeads(client, tenant, {
      tab: "open",
      today,
      search: withDate.name,
      limit: 50,
      offset: 0,
    });
    assert.equal(byDate.ok, true, String(byDate.error));
    assert.equal(byDate.ok ? byDate.data.rows[0]?.id : "", withDate.id);

    const byNone = await listLeads(client, tenant, {
      tab: "open",
      today,
      search: withoutDate.name,
      limit: 50,
      offset: 0,
    });
    assert.equal(byNone.ok, true, String(byNone.error));
    assert.equal(byNone.ok ? byNone.data.rows[0]?.id : "", withoutDate.id);
  });

  test("the No date filter returns only leads with no date", async () => {
    const rows = await listLeads(client, tenant, {
      tab: "open",
      today,
      due: "none",
      limit: 50,
      offset: 0,
    });
    assert.equal(rows.ok, true, String(rows.error));
    assert.ok(rows.ok && rows.data.rows.length > 0, "at least one no-date lead");
    assert.ok(
      rows.ok && rows.data.rows.every((row) => row.action_due === null),
      "every row has no date",
    );
  });

  test("a Later lead with no date is refused", async () => {
    const lead = await makeLead("later-none");
    const refused = await client.rpc("close_lead", {
      p_contact_id: lead.id,
      p_state: "later",
      p_reason: null,
      p_later_until: null,
    });
    assert.notEqual(refused.error, null);
    assert.match(refused.error?.message ?? "", /revisit date/);
  });

  test("the tab counts come from the database", async () => {
    const counts = await leadTabCounts(client, tenant);
    assert.equal(counts.ok, true, String(counts.error));
    if (!counts.ok) return;
    assert.ok(counts.data.open >= 6, "the open count holds the created leads");
    assert.equal(counts.data.all, counts.data.open + counts.data.later + counts.data.won + counts.data.lost);
  });
}
