import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * A person adds a lead by hand. The rows prove the write lands and reads first,
 * and the outcome proves a panel can never close on anything but a made lead.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP lead by hand test: Supabase environment is not set.");
} else {
  const { createLead } = await import("@/lib/db/contacts");
  const { listLeads } = await import("@/lib/db/leads");
  const { LEAD_NOT_ADDED, leadAddOutcome } = await import("@/lib/leads");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const tenants = [];
  const users = [];
  let client;
  let tenantId;
  let userId;
  let email;

  async function tenant() {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Hand lead QA ${stamp}`,
        slug: `hand-lead-qa-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function owner(id) {
    email = `hand-lead-${stamp}@example.com`;
    const password = `Hand-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    userId = created.data.user.id;
    users.push(userId);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: id, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: id, active_tenant_id: id })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return signed;
  }

  beforeAll(async () => {
    tenantId = await tenant();
    client = await owner(tenantId);
  });

  afterAll(async () => {
    if (client) await client.auth.signOut();
    for (const id of tenants) await service.from("audit_log").delete().eq("tenant_id", id);
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("a lead typed by hand is written and reads first on Leads", async () => {
    const made = await createLead(client, tenantId, {
      name: "Typed Lead One",
      phone: `+1667${String(stamp).slice(-6)}01`,
      email: `typed-${stamp}@example.com`,
      source: "manual",
    });
    assert.equal(made.ok, true, String(made.error));
    assert.equal(made.ok && made.data.created, true);

    const listed = await listLeads(client, tenantId, {
      tab: "open",
      today: "2026-12-13",
      limit: 50,
      offset: 0,
    });
    assert.equal(listed.ok, true, String(listed.error));
    assert.equal(listed.ok && listed.data.rows[0]?.name, "Typed Lead One");
    assert.equal(listed.ok && listed.data.total, 1);
  });

  test("a panel closes on a made lead and on nothing else", () => {
    assert.equal(leadAddOutcome({ status: "created", message: "Ana is on your Leads page." }).status, "created");

    const duplicate = leadAddOutcome({
      status: "duplicate",
      message: "Ana is already on your list.",
      duplicate: { id: "abc", name: "Ana", lifecycle: "lead" },
    });
    assert.equal(duplicate.status, "duplicate");

    const refused = leadAddOutcome({ status: "refused", message: LEAD_NOT_ADDED });
    assert.equal(refused.status, "refused");
    assert.equal(refused.message, LEAD_NOT_ADDED);

    // The shape the old action sent back: no error, no lead. It used to close
    // as if it worked. It must now read as a refusal.
    assert.equal(leadAddOutcome({ error: null, created: true }).status, "refused");
    assert.equal(leadAddOutcome({ error: null, created: false }).status, "refused");
    assert.equal(leadAddOutcome(null).status, "refused");
    assert.equal(leadAddOutcome({ status: "duplicate" }).status, "refused");
  });

  test("the action answers created, duplicate and refused, and the panel reads it", async () => {
    const realSession = await import("@/lib/auth/session");
    mock.module("@/lib/supabase/server", () => ({ getServerSupabase: async () => client }));
    mock.module("@/lib/auth/session", () => ({
      ...realSession,
      getClientSession: async () => ({
        ok: true,
        data: {
          userId,
          email,
          role: "client_admin",
          tenant: { id: tenantId, timezone: "UTC" },
        },
      }),
    }));
    mock.module("next/cache", () => ({ revalidatePath: () => {} }));

    const { createLeadAction } = await import("@/app/(client)/leads/actions");
    const phone = `+1680${String(stamp).slice(-6)}11`;

    const created = await createLeadAction({
      name: "Action Lead One",
      phone,
      email: `action-${stamp}@example.com`,
      company: "",
      source: "manual",
      notes: "",
    });
    assert.equal(created.status, "created", JSON.stringify(created));
    assert.equal(leadAddOutcome(created).status, "created");
    assert.match(created.message, /is on your Leads page/);

    const { data: row, error } = await service
      .from("contacts")
      .select("id, name")
      .eq("tenant_id", tenantId)
      .eq("phone", phone)
      .maybeSingle();
    assert.equal(error, null, String(error));
    assert.equal(row?.name, "Action Lead One", "the action really wrote the lead");

    const again = await createLeadAction({
      name: "Action Lead One Twice",
      phone,
      email: "",
      company: "",
      source: "manual",
      notes: "",
    });
    assert.equal(again.status, "duplicate", JSON.stringify(again));
    assert.equal(again.duplicate?.id, row.id);
    assert.equal(leadAddOutcome(again).status, "duplicate", "the duplicate opens the dialog, not a close");

    const refused = await createLeadAction({
      name: "Action Lead Bad Mail",
      phone: `+1680${String(stamp).slice(-6)}12`,
      email: "not-an-email",
      company: "",
      source: "manual",
      notes: "",
    });
    assert.equal(refused.status, "refused", JSON.stringify(refused));
    assert.match(refused.message, /email address/, "the refusal names the field");
    assert.equal(leadAddOutcome(refused).status, "refused", "a refusal can never close the panel");
  });
}
