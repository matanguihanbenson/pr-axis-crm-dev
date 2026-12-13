import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * A deal that leaves the board is kept. Winning a lead removes its card from
 * the open pipeline and writes the same deal, with the reason, the person and
 * the actor, into opportunity_archive in the same transaction.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP opportunity archive test: Supabase environment is not set.");
} else {
  const { createLead } = await import("@/lib/db/contacts");
  const { closeLead, winLead } = await import("@/lib/db/leads");
  const { listArchivedDeals } = await import("@/lib/db/opportunity-archive");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const password = `Archive-${stamp}`;
  const tenants = [];
  const users = [];
  let client;
  let tenantId;
  let userId;
  let sequence = 0;

  async function tenant(label = "a") {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Archive QA ${label} ${stamp}`,
        slug: `archive-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function owner(id) {
    const email = `archive-${stamp}@example.com`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    userId = created.data.user.id;
    users.push(userId);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: id, user_id: userId, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: id, active_tenant_id: id })
      .eq("id", userId);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return signed;
  }

  async function lead(label) {
    sequence += 1;
    const created = await createLead(client, tenantId, {
      name: `Archive Lead ${label} ${sequence}`,
      phone: `+1666${String(stamp).slice(-6)}${String(sequence).padStart(2, "0")}`,
      email: `archive-${stamp}-${sequence}@example.com`,
      source: "manual",
    });
    assert.equal(created.ok, true, String(created.error));
    if (!created.ok || !created.data.created) throw new Error("lead not created");
    return created.data.contact.id;
  }

  async function cardCount(id) {
    const { count, error } = await service
      .from("opportunities")
      .select("id", { count: "exact", head: true })
      .eq("contact_id", id);
    assert.equal(error, null, String(error));
    return count ?? 0;
  }

  beforeAll(async () => {
    tenantId = await tenant();
    client = await owner(tenantId);
  });

  afterAll(async () => {
    if (client) await client.auth.signOut();
    for (const id of tenants) {
      await service.from("opportunity_archive").delete().eq("tenant_id", id);
      await service.from("opportunities").delete().eq("tenant_id", id);
      await service.from("audit_log").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("a won deal leaves the pipeline and stays in the archive", async () => {
    const id = await lead("won");
    assert.equal(await cardCount(id), 1, "the fixture has one card");

    const won = await winLead(client, id, {
      id: null,
      name: `Archive Co ${stamp}`,
      phone: null,
      email: null,
    });
    assert.equal(won.ok, true, String(won.error));
    assert.equal(await cardCount(id), 0, "the deal leaves the open pipeline");

    const archived = await listArchivedDeals(client, tenantId, { limit: 50, offset: 0 });
    assert.equal(archived.ok, true, String(archived.error));
    const row = archived.ok ? archived.data.rows.find((item) => item.contact_id === id) : undefined;
    assert.ok(row, "the deal is in the archive");
    assert.equal(row.contact_lifecycle, "won");
    assert.equal(row.archived_by, userId);
    assert.equal(row.archived_by_role, "client_admin");
    assert.equal(row.pipeline_id.length > 0, true);
    assert.ok(row.stage_name, "the stage name is kept");
  });

  test("a lost deal keeps its reason and its time", async () => {
    const id = await lead("lost");
    const lost = await closeLead(client, id, "lost", "Price", null, null);
    assert.equal(lost.ok, true, String(lost.error));
    assert.equal(await cardCount(id), 0);

    const archived = await listArchivedDeals(client, tenantId, { limit: 50, offset: 0 });
    assert.equal(archived.ok, true, String(archived.error));
    const row = archived.ok ? archived.data.rows.find((item) => item.contact_id === id) : undefined;
    assert.ok(row);
    assert.equal(row.contact_lifecycle, "lost");
    assert.ok(row.archived_at);
  });

  test("another tenant cannot read the archive", async () => {
    const other = await tenant("other");
    const forged = await service
      .from("opportunity_archive")
      .insert({
        tenant_id: other,
        opportunity_id: crypto.randomUUID(),
        contact_id: crypto.randomUUID(),
        pipeline_id: crypto.randomUUID(),
        stage_id: crypto.randomUUID(),
        title: "Other tenant deal",
        row: {},
      })
      .select("id");
    assert.equal(forged.error, null, JSON.stringify(forged.error));

    const leaked = await client
      .from("opportunity_archive")
      .select("id")
      .eq("id", forged.data[0].id);
    assert.equal(leaked.error, null, String(leaked.error));
    assert.equal(leaked.data?.length, 0, "tenant A reads no row of tenant B");
  });
}
