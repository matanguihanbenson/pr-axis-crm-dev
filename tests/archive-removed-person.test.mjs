import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * DA34: an archived row names its person. The name is a link only while the
 * person still exists, so a person the purge removed never leads to a 404.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP archive removed person test: Supabase environment is not set.");
} else {
  const { createLead, listContactNames } = await import("@/lib/db/contacts");
  const { winLead } = await import("@/lib/db/leads");
  const { archivePerson, listArchivedDeals } = await import("@/lib/db/opportunity-archive");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const password = `Removed-${stamp}`;
  const tenants = [];
  const users = [];
  let client;
  let tenantId;
  let sequence = 0;

  async function tenant() {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Removed person QA ${stamp}`,
        slug: `removed-person-qa-${stamp}`,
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
    const email = `removed-${stamp}@example.com`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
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

  async function archivedPerson(label) {
    sequence += 1;
    const made = await createLead(client, tenantId, {
      name: `Removed Check ${label} ${sequence}`,
      phone: `+1669${String(stamp).slice(-6)}${String(sequence).padStart(2, "0")}`,
      email: `removed-${stamp}-${sequence}@example.com`,
      source: "manual",
    });
    assert.equal(made.ok, true, String(made.error));
    if (!made.ok || !made.data.created) throw new Error("lead not created");
    const id = made.data.contact.id;
    const won = await winLead(client, id, {
      id: null,
      name: `Removed Co ${stamp} ${sequence}`,
      phone: null,
      email: null,
    });
    assert.equal(won.ok, true, String(won.error));
    return id;
  }

  async function liveIdsFor(ids) {
    const live = await listContactNames(client, tenantId, ids);
    assert.equal(live.ok, true, String(live.error));
    return new Set(live.ok ? live.data.map((row) => row.id) : []);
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
      await service.from("contacts").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("a removed person reads as a plain name with no contacts link", async () => {
    const goneId = await archivedPerson("gone");
    const keptId = await archivedPerson("kept");

    const archived = await listArchivedDeals(client, tenantId, { limit: 50, offset: 0 });
    assert.equal(archived.ok, true, String(archived.error));
    const rows = archived.ok ? archived.data.rows : [];
    const gone = rows.find((row) => row.contact_id === goneId);
    const kept = rows.find((row) => row.contact_id === keptId);
    assert.ok(gone, "the removed person's deal is still archived");
    assert.ok(kept);

    const removed = await service.from("contacts").delete().eq("id", goneId);
    assert.equal(removed.error, null, String(removed.error));

    const liveIds = await liveIdsFor([goneId, keptId]);
    assert.equal(liveIds.has(goneId), false, "the purge removed the person");
    assert.equal(liveIds.has(keptId), true);

    const gonePerson = archivePerson(gone, liveIds);
    assert.equal(gonePerson.href, null, "no link to a person who is gone");
    assert.equal(gonePerson.name, gone.contact_name, "the row still says whose deal it was");
    assert.ok(gonePerson.note, "the row says the person was removed");

    const keptPerson = archivePerson(kept, liveIds);
    assert.equal(keptPerson.href, `/contacts/${keptId}`, "a live person still links");
    assert.equal(keptPerson.note, null);

    assert.equal(archivePerson(gone, new Set()).href, null, "a failed read links nothing");
    assert.equal(archivePerson(gone, null).href, null);
    assert.equal(
      archivePerson({ contact_id: goneId, contact_name: null }, liveIds).name,
      "Not recorded",
    );
  });

  test("a soft-deleted person reads as removed, with no link", async () => {
    const id = await archivedPerson("soft");
    const deleted = await service
      .from("contacts")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    assert.equal(deleted.error, null, String(deleted.error));

    const archived = await listArchivedDeals(client, tenantId, { limit: 50, offset: 0 });
    assert.equal(archived.ok, true, String(archived.error));
    const row = archived.ok ? archived.data.rows.find((item) => item.contact_id === id) : undefined;
    assert.ok(row, "the deal is still archived");

    const liveIds = await liveIdsFor([id]);
    assert.equal(liveIds.has(id), false, "a deleted person is not living");

    const person = archivePerson(row, liveIds);
    assert.equal(person.href, null, "no link to a deleted person");
    assert.equal(person.name, row.contact_name);
    assert.equal(person.note, "Removed from your contacts.");
  });

  test("the page builds no contacts link of its own", () => {
    const page = readFileSync("app/(client)/pipeline/archive/page.tsx", "utf8");
    assert.doesNotMatch(page, /\/contacts\/\$\{/, "the only contacts href comes from archivePerson");
    assert.match(page, /archivePerson\(row, liveIds\)/);
  });
}
