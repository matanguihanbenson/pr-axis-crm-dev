import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * T-145: Mark won, Mark lost, Set later and Edit. Each action is proved by its
 * stored effect, a bad write leaves the lead as it was, and the search reads
 * the company name.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP lead actions test: Supabase environment is not set.");
} else {
  const { createLead } = await import("@/lib/db/contacts");
  const { closeLead, listLeads, reopenLead, updateLead, winLead } = await import("@/lib/db/leads");
  const { createCompany, setContactCompany } = await import("@/lib/db/companies");
  const { LEAD_EMPTY_COPY, leadFieldErrors } = await import("@/lib/leads");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const password = `Actions-${stamp}`;
  const tenants = [];
  const users = [];
  let client;
  let tenantId;
  let sequence = 0;

  async function tenant() {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Actions QA ${stamp}`,
        slug: `actions-qa-${stamp}`,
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
    const email = `actions-${stamp}@example.com`;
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

  async function lead(label) {
    sequence += 1;
    const created = await createLead(client, tenantId, {
      name: `Action Lead ${label} ${sequence}`,
      phone: `+1666${String(stamp).slice(-6)}${String(sequence).padStart(2, "0")}`,
      email: `action-${stamp}-${sequence}@example.com`,
      source: "manual",
    });
    assert.equal(created.ok, true, String(created.error));
    if (!created.ok || !created.data.created) throw new Error("lead not created");
    return created.data;
  }

  async function person(id) {
    const { data, error } = await service
      .from("contacts")
      .select("lifecycle, won_at, lost_at, lost_reason, later_until, name, company_id")
      .eq("id", id)
      .single();
    assert.equal(error, null, String(error));
    return data;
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
    for (const id of tenants) await service.from("audit_log").delete().eq("tenant_id", id);
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("won sets the won date, removes the card and keeps the company", async () => {
    const created = await lead("won");
    const won = await winLead(client, created.contact.id, {
      id: null,
      name: `Won Co ${stamp}`,
      phone: created.contact.phone,
      email: created.contact.email,
    });
    assert.equal(won.ok, true, String(won.error));
    assert.ok(won.ok && won.data, "a company is returned");

    const row = await person(created.contact.id);
    assert.equal(row.lifecycle, "won");
    assert.ok(row.won_at, "the won date is stored");
    assert.equal(row.company_id, won.ok ? won.data : null);
    assert.equal(await cardCount(created.contact.id), 0, "the card is gone");
  });

  test("lost stores the reason and the time", async () => {
    const created = await lead("lost");
    const lost = await closeLead(client, created.contact.id, "lost", "Price", null, null);
    assert.equal(lost.ok, true, String(lost.error));
    const row = await person(created.contact.id);
    assert.equal(row.lifecycle, "lost");
    assert.equal(row.lost_reason, "Price");
    assert.ok(row.lost_at, "the lost time is stored");
  });

  test("a won lead reopens on the Open tab with a card", async () => {
    const created = await lead("reopen");
    const won = await winLead(client, created.contact.id, {
      id: null,
      name: `Reopen Co ${stamp}`,
      phone: created.contact.phone,
      email: created.contact.email,
    });
    assert.equal(won.ok, true, String(won.error));

    const reopened = await reopenLead(client, created.contact.id);
    assert.equal(reopened.ok, true, String(reopened.error));
    const row = await person(created.contact.id);
    assert.equal(row.lifecycle, "lead");
    assert.equal(row.won_at, null);
    assert.equal(await cardCount(created.contact.id), 1, "a card is back");
  });

  test("later moves the lead and it comes back on its date", async () => {
    const created = await lead("later");
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + 14);
    const later = date.toISOString().slice(0, 10);
    const closed = await closeLead(client, created.contact.id, "later", null, later, null);
    assert.equal(closed.ok, true, String(closed.error));
    let row = await person(created.contact.id);
    assert.equal(row.lifecycle, "later");
    assert.equal(row.later_until, later);
    assert.equal(await cardCount(created.contact.id), 0);

    const reopened = await client.rpc("reopen_lead", { p_contact_id: created.contact.id });
    assert.equal(reopened.error, null, String(reopened.error));
    row = await person(created.contact.id);
    assert.equal(row.lifecycle, "lead");
    assert.equal(await cardCount(created.contact.id), 1, "a card is back");
  });

  test("a failed write leaves the lead as it was", async () => {
    const created = await lead("failed");
    const refused = await closeLead(client, created.contact.id, "lost", "Pricee", null, null);
    assert.equal(refused.ok, false);
    const row = await person(created.contact.id);
    assert.equal(row.lifecycle, "lead");
    assert.equal(await cardCount(created.contact.id), 1);
  });

  test("edit changes one field", async () => {
    const created = await lead("edit");
    const saved = await updateLead(client, tenantId, created.contact.id, {
      name: "Edited Name",
      phone: created.contact.phone,
      email: created.contact.email ?? "",
      company: "",
      notes: "A note",
    });
    assert.equal(saved.ok, true, String(saved.error));
    const row = await person(created.contact.id);
    assert.equal(row.name, "Edited Name");
  });

  test("a bad edit is refused beside the field", async () => {
    const first = await lead("taken");
    const second = await lead("edit-bad");
    const saved = await updateLead(client, tenantId, second.contact.id, {
      name: second.contact.name,
      phone: first.contact.phone,
      email: second.contact.email ?? "",
      company: "",
      notes: "",
    });
    assert.equal(saved.ok, false);
    assert.equal(saved.ok ? null : saved.error.detail?.field, "phone");
    assert.equal((await person(second.contact.id)).name, second.contact.name);

    const checked = leadFieldErrors({ name: "Aj", phone: "abc12345", email: "no-at" });
    assert.equal(checked.phone, "Use digits only, with at least 7 digits.");
    assert.equal(checked.email, "Add a full email address, like name@example.com.");
  });

  test("the search reads the company name", async () => {
    const created = await lead("company");
    const company = await createCompany(client, tenantId, { name: `Searchable Co ${stamp}` });
    assert.equal(company.ok, true, String(company.error));
    const linked = await setContactCompany(
      client,
      tenantId,
      created.contact.id,
      company.ok ? company.data.company.id : "",
    );
    assert.equal(linked.ok, true, String(linked.error));

    const found = await listLeads(client, tenantId, {
      tab: "open",
      today: "2000-01-01",
      search: `Searchable Co ${stamp}`,
      limit: 50,
      offset: 0,
      sort: "came",
      dir: "desc",
    });
    assert.equal(found.ok, true, String(found.error));
    assert.ok(
      found.ok && found.data.rows.some((row) => row.id === created.contact.id),
      "the person is found by the company name",
    );
    assert.equal(
      LEAD_EMPTY_COPY.search.description,
      "No lead matches that search. Try a name, a phone number, an email or a company.",
    );
  });
}
