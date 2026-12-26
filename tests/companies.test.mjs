import { readFileSync } from "node:fs";
import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { databaseUrlFromEnv } from "./support/database.mjs";
import { assertSameProject } from "./support/project-ref.mjs";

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
  const { createPerson, readActivityPage } = await import("@/lib/db/contacts");
  const {
    countCompanies,
    createCompany,
    listCompaniesWithCounts,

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

  test("company activity pages across people and sources without gaps after a newer insert", async () => {
    assertSameProject(url, databaseUrlFromEnv());
    const ok = ({ data, error }) => {
      assert.equal(error, null, error?.message);
      return data;
    };
    const company = ok(await service.from("companies").insert({
      tenant_id: tenantId, name: "Activity paging QA",
    }).select("id").single());
    const people = ok(await service.from("contacts").insert([
      { tenant_id: tenantId, company_id: company.id, name: "Activity A", source: "manual" },
      { tenant_id: tenantId, company_id: company.id, name: "Activity B", source: "manual" },
      { tenant_id: tenantId, name: "Outside company", source: "manual" },
    ]).select("id"));
    const at = "2026-12-10T12:00:00.123456Z";
    const ids = Array.from({ length: 42 }, () => crypto.randomUUID()).sort().reverse();
    for (const [table, fields] of [
      ["messages", { channel: "sms", direction: "outbound", body: "Message", sent_at: at }],
      ["appointments", { title: "Visit", starts_at: at, ends_at: "2026-12-10T13:00:00Z" }],
      ["workflow_runs", { workflow: "pr-axis-missed-call", event: "missed-call", status: "ok", created_at: at }],
    ]) {
      ok(await service.from(table).insert(ids.map((id, i) => ({
        ...fields, id, tenant_id: tenantId, contact_id: people[i % 2].id,
      }))));
    }
    const message = {
      tenant_id: tenantId, channel: "sms", direction: "inbound",
      sent_at: "2026-12-10T12:00:00.123457Z",
    };
    ok(await service.from("messages").insert({ ...message, contact_id: people[2].id, body: "Outside" }));
    const enabled = ["instant_reply", "appointment", "missed_call"];
    const scope = { companyId: company.id };
    const read = async (cursor, newer = false) => {
      const result = await readActivityPage(client, tenantId, scope, enabled, cursor, newer);
      assert.equal(result.ok, true, result.error?.message);
      return result.data;
    };
    const keys = page => page.items.map(({ kind, id }) => kind + ":" + id);
    const first = await read();
    assert.equal(first.previous, undefined);
    ok(await service.from("messages").insert({ ...message, contact_id: people[0].id, body: "New arrival" }));
    const second = await read(first.next);
    const third = await read(second.next);
    assert.deepEqual([first.items.length, second.items.length, third.items.length], [50, 50, 26]);
    assert.equal(third.next, undefined);
    assert.deepEqual([...keys(first), ...keys(second), ...keys(third)],
      ids.flatMap(id => ["workflow", "message", "appointment"].map(kind => kind + ":" + id)));
    assert.deepEqual(keys(await read(third.previous, true)), keys(second));
    assert.deepEqual(keys(await read(second.previous, true)), keys(first));
    assert.equal((await read()).items[0].description, "New arrival");
    const foreign = await readActivityPage(client, crypto.randomUUID(), scope, enabled);
    assert.equal(foreign.ok, false);
    assert.equal(foreign.error.detail.databaseCode, "42501");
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

  test("the company list searches names and websites and counts all companies", async () => {
    const domain = `web-${stamp}.example.com`;
    const company = await createCompany(client, tenantId, {
      name: `Website Co ${stamp}`,
      website: `https://${domain}`,
    });
    assert.equal(company.ok, true, String(company.error));
    const byWebsite = await listCompaniesWithCounts(client, tenantId, {
      search: domain,
      limit: 50,
      offset: 0,
    });
    assert.equal(byWebsite.ok, true, String(byWebsite.error));
    assert.ok(byWebsite.data.rows.some((row) => row.id === company.data.company.id));
    const counted = await countCompanies(client, tenantId);
    assert.equal(counted.ok, true, String(counted.error));
    assert.ok(counted.data >= 1);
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

    const linked = await client
      .from("contacts")
      .select("company_id, lifecycle")
      .eq("id", person.data.id)
      .single();
    assert.equal(linked.error, null, String(linked.error));
    assert.equal(linked.data.company_id, company.ok ? company.data.company.id : "");
    assert.equal(linked.data.lifecycle, "won");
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

test("the company filters, orders, links and words stay together", async () => {
  const {
    COMPANY_FILTERS,
    COMPANY_FILTER_LABEL,
    COMPANY_LIST_EMPTY,
    COMPANY_SORT_FALLBACK,
    companiesListHref,
    companyFilter,
    companyOtherCurrencyWords,
    companyOwedCountWords,
    companySort,
  } = await import("@/lib/companies-list");
  const { quietCutoff } = await import("@/lib/db/company-filters");
  assert.deepEqual([...COMPANY_FILTERS], ["all", "owes", "quiet", "new"]);
  assert.equal(COMPANY_FILTER_LABEL.owes, "Owes you money");
  assert.equal(COMPANY_FILTER_LABEL.quiet, "No contact in 30 days");
  assert.equal(COMPANY_FILTER_LABEL.new, "Added this month");
  assert.equal(companyFilter("nonsense"), "all");
  assert.equal(companySort("nonsense"), "newest");
  assert.equal(
    companiesListHref({ q: "acme", filter: "owes", sort: "owed" }),
    "/companies?q=acme&filter=owes&sort=owed",
  );
  assert.equal(companiesListHref({ filter: "all", sort: "newest" }), "/companies");
  assert.equal(
    companyOwedCountWords(12, 430000, "$4,300"),
    "12 companies owe you money, $4,300 in total.",
  );
  assert.equal(
    companyOwedCountWords(1, 10000, "$100"),
    "1 company owes you money, $100 in total.",
  );
  assert.equal(companyOtherCurrencyWords(["EUR"]), "Invoices in EUR are not counted.");
  assert.equal(companyOtherCurrencyWords([]), null);
  assert.equal(quietCutoff("2026-12-26"), "2026-11-26");
  assert.ok(COMPANY_SORT_FALLBACK.includes("newest first"));
  for (const filter of COMPANY_FILTERS) {
    assert.ok(COMPANY_LIST_EMPTY[filter].title.length > 0);
    assert.ok(COMPANY_LIST_EMPTY[filter].how.includes("Clear the filter") || filter === "all");
  }

  const page = readFileSync("app/(client)/companies/page.tsx", "utf8");
  assert.match(page, /COMPANY_FILTERS\.map/);
  assert.match(page, /COMPANY_SORTS\.map/);
  assert.match(page, /companyOwedCountWords\(owedMap\.size/);
  assert.match(page, /COMPANY_SORT_FALLBACK/);
  assert.match(page, /readCompanyOwed\(supabase, tenantId, currency\)/);
  assert.match(page, /readCompanyLastActivity\(supabase, tenantId\)/);
  assert.match(page, /addedSince: filter === "new"/);
  const reader = readFileSync("lib/db/companies.ts", "utf8");
  assert.match(reader, /owedIds/);
  assert.match(reader, /\.in\("id", owedIds\)/);
  const facts = readFileSync("lib/db/company-filters.ts", "utf8");
  assert.match(facts, /state"?, "sent"?\)?/);
  assert.match(facts, /\.eq\("tenant_id", tenantId\)/);
});
