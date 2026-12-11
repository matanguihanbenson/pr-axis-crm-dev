import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The Companies page read and the Add person write: counts come from the
 * database, the people list carries each state, the company can be renamed,
 * and a second person with the same phone or email is refused.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP companies test: Supabase environment is not set.");
} else {
  const { createPerson } = await import("@/lib/db/contacts");
  const {
    createCompany,
    listCompaniesWithCounts,
    listCompanyPeople,
    setContactCompany,
    updateCompany,
  } = await import("@/lib/db/companies");
  const { personFieldErrors } = await import("@/lib/people");
  const { companyPeopleLine } = await import("@/lib/companies");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const password = `Companies-${stamp}`;
  const tenants = [];
  const users = [];
  let client;
  let tenantId;

  async function tenant() {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Companies QA ${stamp}`,
        slug: `companies-qa-${stamp}`,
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
    const email = `companies-${stamp}@example.com`;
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

  beforeAll(async () => {
    tenantId = await tenant();
    client = await owner(tenantId);
  });

  afterAll(async () => {
    if (client) await client.auth.signOut();
    for (const id of tenants) await service.from("audit_log").delete().eq("tenant_id", id);
    for (const id of tenants) await service.from("contacts").delete().eq("tenant_id", id);
    for (const id of tenants) await service.from("companies").delete().eq("tenant_id", id);
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the list counts the people who hold each company", async () => {
    const company = await createCompany(client, tenantId, { name: `Northline ${stamp}` });
    assert.equal(company.ok, true, String(company.error));
    const person = await createPerson(client, tenantId, {
      name: `Count Person ${stamp}`,
      phone: `+1677${String(stamp).slice(-7)}`,
      email: `count-${stamp}@example.com`,
    });
    assert.equal(person.ok, true, String(person.error));
    assert.equal(person.ok && person.data.created, true);
    if (!person.ok || !person.data.created) throw new Error("person not created");
    await setContactCompany(client, tenantId, person.data.id, company.ok ? company.data.company.id : "");

    const list = await listCompaniesWithCounts(client, tenantId, {
      search: `Northline ${stamp}`,
      limit: 50,
      offset: 0,
    });
    assert.equal(list.ok, true, String(list.error));
    assert.equal(list.ok ? list.data.total : 0, 1);
    assert.equal(list.ok ? list.data.rows[0].people_count : 0, 1);
    assert.equal(companyPeopleLine(1), "1 person");
    assert.equal(companyPeopleLine(0), "No one yet");
    assert.equal(companyPeopleLine(3), "3 people");
  });

  test("the company page lists its people with their state", async () => {
    const company = await createCompany(client, tenantId, { name: `State Co ${stamp}` });
    assert.equal(company.ok, true, String(company.error));
    const person = await createPerson(client, tenantId, {
      name: `State Person ${stamp}`,
      phone: null,
      email: `state-${stamp}@example.com`,
    });
    assert.equal(person.ok, true, String(person.error));
    assert.equal(person.ok && person.data.created, true, "an email alone is enough");
    if (!person.ok || !person.data.created) throw new Error("person not created");
    await setContactCompany(client, tenantId, person.data.id, company.ok ? company.data.company.id : "");

    const people = await listCompanyPeople(client, tenantId, company.ok ? company.data.company.id : "");
    assert.equal(people.ok, true, String(people.error));
    assert.equal(people.ok ? people.data.length : 0, 1);
    assert.equal(people.ok ? people.data[0].lifecycle : "", "won");
  });

  test("the company can be renamed", async () => {
    const company = await createCompany(client, tenantId, { name: `Old Name ${stamp}` });
    assert.equal(company.ok, true, String(company.error));
    const id = company.ok ? company.data.company.id : "";
    const renamed = await updateCompany(client, tenantId, id, { name: `New Name ${stamp}` });
    assert.equal(renamed.ok, true, String(renamed.error));
    assert.equal(renamed.ok ? renamed.data.name : "", `New Name ${stamp}`);
  });

  test("a second person with the same phone is refused", async () => {
    const phone = `+1688${String(stamp).slice(-7)}`;
    const first = await createPerson(client, tenantId, {
      name: `First ${stamp}`,
      phone,
      email: `first-${stamp}@example.com`,
    });
    assert.equal(first.ok && first.data.created, true);
    const second = await createPerson(client, tenantId, {
      name: `Second ${stamp}`,
      phone,
      email: `second-${stamp}@example.com`,
    });
    assert.equal(second.ok, true, String(second.error));
    assert.equal(second.ok && second.data.created, false);
    assert.equal(
      second.ok && !second.data.created ? second.data.duplicate.name : "",
      `First ${stamp}`,
    );
  });

  test("a person needs a name and one way to reach them", () => {
    const empty = personFieldErrors({ name: "", phone: "", email: "" });
    assert.equal(empty.name, "Add a name for this person.");
    assert.equal(empty.phone, "Add a phone number or an email for this person.");
    assert.deepEqual(personFieldErrors({ name: "Aj", phone: "", email: "" }).phone,
      "Add a phone number or an email for this person.");
    assert.deepEqual(personFieldErrors({ name: "Aj", phone: "", email: "aj@example.com" }), {});
    assert.equal(
      personFieldErrors({ name: "Aj", phone: "abc", email: "" }).phone,
      "Use digits only, with at least 7 digits.",
    );
  });
}
