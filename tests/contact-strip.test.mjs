import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

mock.module("server-only", () => ({}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

const {
  CONTACTS_LIST_EMPTY,
  CONTACTS_STRIP,
  buildContactsStripSummary,
  contactCompanyWords,
  contactStripChangeLine,
  contactStripEmptyLine,
  contactStripHref,
  contactStripLabel,
  contactStripOwedValues,
  contactStripWindow,
  isContactStripFilter,
} = await import("@/lib/contacts-list");
const { getContactsStripSummary } = await import("@/lib/db/contacts-summary");
const { countContacts, listContacts } = await import("@/lib/db/contacts");
const { ContactsListSummary } = await import("@/components/client/contacts/ContactsListSummary");

const TODAY = "2026-12-24";
const TIME_ZONE = "Asia/Manila";

test("the 30 day window follows the business time zone and the previous 30 days", () => {
  const window = contactStripWindow(TODAY, TIME_ZONE);
  assert.equal(window.startIso, "2026-11-24T16:00:00.000Z", "November 25 starts at 4pm UTC in Manila");
  assert.equal(window.endIso, "2026-12-24T16:00:00.000Z", "December 25 starts at 4pm UTC in Manila");
  assert.equal(window.previousEndIso, window.startIso);
  assert.equal(window.previousStartIso, "2026-10-25T16:00:00.000Z");

  const ny = contactStripWindow("2026-03-09", "America/New_York");
  assert.equal(ny.startIso, "2026-02-08T05:00:00.000Z", "the window starts on Eastern Standard Time");
  assert.equal(ny.endIso, "2026-03-10T04:00:00.000Z", "the window ends after the spring change");
});

test("the strip helper keeps zero numbers, filters and labels", () => {
  assert.deepEqual(CONTACTS_STRIP.map((item) => item.label), [
    "Contacts in",
    "New this 30 days",
    "Owed by contacts",
    "No tags yet",
  ]);
  assert.equal(isContactStripFilter("owed"), true);
  assert.equal(isContactStripFilter("all"), false);
  assert.equal(contactStripLabel("no-tags"), "No tags yet");
  assert.equal(contactStripEmptyLine("owed"), CONTACTS_LIST_EMPTY.owed);
  assert.equal(contactStripHref({ filter: "new", active: false }), "/contacts?filter=new");
  assert.equal(contactStripHref({ filter: "new", active: true }), "/contacts");
  assert.equal(contactCompanyWords(0), "0 companies");
  assert.equal(contactCompanyWords(1), "1 company");
  assert.equal(contactCompanyWords(3), "3 companies");

  assert.equal(contactStripChangeLine(5, 2), "3 more than the 30 days before");
  assert.equal(contactStripChangeLine(2, 5), "3 fewer than the 30 days before");
  assert.equal(contactStripChangeLine(1, 1), "Same as the 30 days before");

  const summary = buildContactsStripSummary({
    contacts: "0",
    companies: 0,
    noTags: 0,
    newContacts: 0,
    previousContacts: 0,
    owedByCurrency: [],
    owedContactIds: [],
  });
  assert.equal(summary.contactCount, 0);
  assert.equal(summary.companyCount, 0);
  assert.equal(summary.newCount, 0);
  assert.equal(summary.noTagCount, 0);
  assert.equal(summary.changeLine, "Same as the 30 days before");
  assert.deepEqual(summary.owed, []);
  assert.deepEqual(summary.owedContactIds, []);
  assert.deepEqual(contactStripOwedValues(summary.owed, "USD"), ["$0.00"]);

  const owed = buildContactsStripSummary({
    contacts: 4,
    companies: 2,
    noTags: 1,
    newContacts: 2,
    previousContacts: 5,
    owedByCurrency: [
      { currency: "usd", owedCents: "12000" },
      { currency: "EUR", owedCents: 5000 },
    ],
    owedContactIds: ["b", "a", "b"],
  });
  assert.equal(owed.changeLine, "3 fewer than the 30 days before");
  assert.deepEqual(owed.owed, [
    { currency: "EUR", owedCents: 5000 },
    { currency: "USD", owedCents: 12000 },
  ]);
  assert.deepEqual(owed.owedContactIds, ["b", "a"]);
  assert.deepEqual(contactStripOwedValues(owed.owed, "USD"), ["€50.00", "$120.00"]);
});

test("the strip renders four pressable tiles, zero numbers and the active filter", () => {
  const zero = buildContactsStripSummary({
    contacts: 0,
    companies: 0,
    noTags: 0,
    newContacts: 0,
    previousContacts: 0,
    owedByCurrency: [],
    owedContactIds: [],
  });
  const html = renderToStaticMarkup(
    createElement(ContactsListSummary, { summary: zero, currency: "USD", activeFilter: "owed" }),
  );
  for (const label of ["Contacts in", "New this 30 days", "Owed by contacts", "No tags yet"]) {
    assert.ok(html.includes(label), label);
  }
  assert.ok(html.includes("0 companies"));
  assert.ok(html.includes("Same as the 30 days before"));
  assert.ok(html.includes("$0.00"));
  assert.ok(html.includes('href="/contacts?filter=new"'));
  assert.ok(html.includes('href="/contacts?filter=no-tags"'));
  assert.ok(html.includes('href="/contacts"'));
  assert.ok(html.includes('aria-current="true"'));
  assert.ok(html.includes("min-h-11"));
  assert.ok(html.includes("rounded-control"));
  assert.equal(html.toLowerCase().includes("shadow"), false);

  const component = readFileSync("components/client/contacts/ContactsListSummary.tsx", "utf8");
  assert.equal(component.includes("shadow"), false);
});

test("the page, browser and migration wire the strip, Showing line and filters", () => {
  const page = readFileSync("app/(client)/contacts/page.tsx", "utf8");
  assert.match(page, /getContactsStripSummary\(supabase, tenantId, \{ today, timeZone \}\)/);
  assert.match(page, /isContactStripFilter\(params\.filter\)/);
  assert.match(page, /<ContactsBrowser/);
  assert.match(page, /filter,/);

  const browser = readFileSync("components/client/ContactsBrowser.tsx", "utf8");
  assert.match(browser, /<ContactsListSummary/);
  assert.match(browser, /activeFilter=\{view\.filter\}/);
  assert.match(browser, /Showing: <span className="font-semibold">\{stripLabel\}<\/span>/);
  assert.match(browser, /clear the filter/);
  assert.match(browser, /contactStripEmptyLine\(view\.filter\)/);
  assert.match(browser, /params\.set\("filter", view\.filter\)/);
  assert.equal(browser.includes("shadow"), false);

  const migration = readFileSync(
    "supabase/migrations/20261223350000_contacts_strip_summary.sql",
    "utf8",
  );
  assert.match(migration, /create or replace function public\.contacts_strip_summary/);
  assert.match(migration, /security invoker/);
  assert.match(migration, /c\.tenant_id = p_tenant/);
  assert.match(migration, /c\.lifecycle = 'won'/);
  assert.match(migration, /c\.deleted_at is null/);
  assert.match(migration, /c\.archived_at is null/);
  assert.match(migration, /i\.state = 'sent'/);
  assert.match(migration, /public\.customer_invoice_payments/);
  assert.match(migration, /grant execute on function public\.contacts_strip_summary/);
  assert.match(migration, /notify pgrst, 'reload schema'/);
  assert.ok(migration.includes("20261223340000_lead_source_summary.sql") === false);
});

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP contact strip database tests: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db = connectDatabase(databaseUrl);
  const stamp = Date.now();
  const tenants = [];
  let sequence = 0;

  async function makeTenant(label, timezone = TIME_ZONE, currency = "USD") {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Contact strip QA ${label} ${stamp}`,
        slug: `contact-strip-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone,
        currency_code: currency,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function addCompany(tenantId, name) {
    const { data, error } = await service
      .from("companies")
      .insert({ tenant_id: tenantId, name })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function addContact(tenantId, input = {}) {
    sequence += 1;
    const createdAt = input.createdAt ?? "2026-12-20T02:00:00.000Z";
    const lifecycle = input.lifecycle ?? "won";
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name: input.name ?? `Contact Strip QA ${sequence}`,
        phone: `+1777${String(stamp).slice(-5)}${String(sequence).padStart(3, "0")}`,
        source: "manual",
        lifecycle,
        won_at: lifecycle === "won" ? createdAt : null,
        tags: input.tags ?? [],
        company_id: input.companyId ?? null,
        created_at: createdAt,
        archived_at: input.archivedAt ?? null,
        deleted_at: input.deletedAt ?? null,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function addInvoice(tenantId, input) {
    sequence += 1;
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        contact_id: input.contactId ?? null,
        company_id: input.companyId ?? null,
        number: `INV-CS-${stamp}-${sequence}`,
        issue_date: "2026-12-10",
        due_date: "2026-12-24",
        currency: input.currency ?? "USD",
        state: input.state ?? "sent",
        total_cents: input.totalCents,
        sent_at: (input.state ?? "sent") === "draft" ? null : "2026-12-10T02:00:00.000Z",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    for (const amount of input.payments ?? []) {
      sequence += 1;
      const payment = await service.from("customer_invoice_payments").insert({
        tenant_id: tenantId,
        invoice_id: data.id,
        amount_cents: amount,
        paid_on: "2026-12-12",
        method: "cash",
      });
      assert.equal(payment.error, null, String(payment.error));
    }
    return data.id;
  }

  beforeAll(async () => {
    const migration = readFileSync(
      "supabase/migrations/20261223350000_contacts_strip_summary.sql",
      "utf8",
    );
    await db.unsafe(migration);
    await db.unsafe(migration);
    await db.unsafe("notify pgrst, 'reload schema'");
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }, 90_000);

  afterAll(async () => {
    for (const tenantId of tenants) {
      await db`delete from public.audit_log where tenant_id = ${tenantId}`;
      await service.from("tenants").delete().eq("id", tenantId);
    }
    await db.close();
  });

  test("counts, companies, no-tag contacts and timezone boundaries match the database", async () => {
    const tenant = await makeTenant("counts");
    const other = await makeTenant("other", "UTC");
    const first = await addCompany(tenant, `Company One ${stamp}`);
    const second = await addCompany(tenant, `Company Two ${stamp}`);
    const third = await addCompany(tenant, `Company Three ${stamp}`);

    const current = await addContact(tenant, {
      name: `Current ${stamp}`,
      createdAt: "2026-12-20T02:00:00.000Z",
      companyId: first,
    });
    const currentTagged = await addContact(tenant, {
      name: `Current Tagged ${stamp}`,
      createdAt: "2026-12-18T02:00:00.000Z",
      companyId: first,
      tags: ["vip"],
    });
    const boundaryIn = await addContact(tenant, {
      name: `Boundary In ${stamp}`,
      createdAt: "2026-11-24T16:30:00.000Z",
      companyId: second,
    });
    const previous = await addContact(tenant, {
      name: `Previous ${stamp}`,
      createdAt: "2026-11-10T02:00:00.000Z",
      companyId: second,
    });
    const boundaryPrevious = await addContact(tenant, {
      name: `Boundary Previous ${stamp}`,
      createdAt: "2026-11-24T15:59:00.000Z",
    });
    const future = await addContact(tenant, {
      name: `Future ${stamp}`,
      createdAt: "2026-12-24T16:30:00.000Z",
      companyId: third,
      tags: ["vip"],
    });
    await addContact(tenant, {
      createdAt: "2026-12-20T02:00:00.000Z",
      archivedAt: "2026-12-21T02:00:00.000Z",
      companyId: first,
    });
    await addContact(tenant, {
      createdAt: "2026-12-20T02:00:00.000Z",
      deletedAt: "2026-12-21T02:00:00.000Z",
      companyId: first,
    });
    await addContact(tenant, {
      createdAt: "2026-12-20T02:00:00.000Z",
      lifecycle: "lead",
      companyId: first,
    });
    await addContact(other, {
      createdAt: "2026-12-20T02:00:00.000Z",
      companyId: await addCompany(other, `Other Company ${stamp}`),
    });

    const result = await getContactsStripSummary(service, tenant, {
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    assert.equal(result.ok, true, result.ok ? "" : result.error.message);
    if (!result.ok) return;
    assert.equal(result.data.contactCount, 6);
    assert.equal(result.data.companyCount, 3, "only live contacts' companies count");
    assert.equal(result.data.newCount, 3, "the Manila boundary day counts in the current window");
    assert.equal(result.data.previousCount, 2, "the earlier Manila day counts in the previous window");
    assert.equal(result.data.noTagCount, 4);
    assert.equal(result.data.changeLine, "1 more than the 30 days before");

    const currentList = await listContacts(service, tenant, {
      lifecycle: "won",
      filter: "new",
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    assert.equal(currentList.ok, true, currentList.ok ? "" : currentList.error.message);
    if (!currentList.ok) return;
    assert.deepEqual(
      currentList.data.map((row) => row.id).sort(),
      [current, currentTagged, boundaryIn].sort(),
    );
    const currentCount = await countContacts(service, tenant, {
      lifecycle: "won",
      filter: "new",
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    assert.equal(currentCount.ok, true);
    if (currentCount.ok) assert.equal(currentCount.data, 3);

    const noTags = await listContacts(service, tenant, {
      lifecycle: "won",
      filter: "no-tags",
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    assert.equal(noTags.ok, true, noTags.ok ? "" : noTags.error.message);
    if (noTags.ok) {
      assert.deepEqual(
        noTags.data.map((row) => row.id).sort(),
        [current, boundaryIn, previous, boundaryPrevious].sort(),
      );
    }

    const allLive = await listContacts(service, tenant, {
      lifecycle: "won",
      filter: "contacts",
      includeDeleted: true,
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    assert.equal(allLive.ok, true, allLive.ok ? "" : allLive.error.message);
    if (allLive.ok) {
      assert.equal(allLive.data.length, 6);
      assert.equal(allLive.data.some((row) => row.id === future), true);
    }
  });

  test("owed totals are per currency on sent invoices of live contacts only", async () => {
    const tenant = await makeTenant("owed");
    const other = await makeTenant("owed-other", "UTC");
    const company = await addCompany(tenant, `Owed Company ${stamp}`);
    const first = await addContact(tenant, { name: `Owed One ${stamp}` });
    const second = await addContact(tenant, { name: `Owed Two ${stamp}`, tags: ["vip"] });
    const archived = await addContact(tenant, {
      name: `Owed Archived ${stamp}`,
      archivedAt: "2026-12-21T02:00:00.000Z",
    });
    const deleted = await addContact(tenant, {
      name: `Owed Deleted ${stamp}`,
      deletedAt: "2026-12-21T02:00:00.000Z",
    });
    const lead = await addContact(tenant, {
      name: `Owed Lead ${stamp}`,
      lifecycle: "lead",
    });

    await addInvoice(tenant, { contactId: first, totalCents: 10000, payments: [3000] });
    await addInvoice(tenant, { contactId: first, totalCents: 5000, currency: "EUR" });
    await addInvoice(tenant, { contactId: second, totalCents: 4000, payments: [1000] });
    await addInvoice(tenant, { contactId: second, totalCents: 2000, payments: [2000] });
    await addInvoice(tenant, { contactId: second, totalCents: 5000, state: "draft" });
    await addInvoice(tenant, { contactId: archived, totalCents: 4000 });
    await addInvoice(tenant, { contactId: deleted, totalCents: 4000 });
    await addInvoice(tenant, { contactId: lead, totalCents: 4000 });
    await addInvoice(tenant, { contactId: null, companyId: company, totalCents: 4000 });
    await addInvoice(other, { contactId: await addContact(other), totalCents: 9000 });

    const result = await getContactsStripSummary(service, tenant, {
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    assert.equal(result.ok, true, result.ok ? "" : result.error.message);
    if (!result.ok) return;
    assert.deepEqual(result.data.owed, [
      { currency: "EUR", owedCents: 5000 },
      { currency: "USD", owedCents: 10000 },
    ]);
    assert.deepEqual(result.data.owedContactIds.sort(), [first, second].sort());

    const owed = await listContacts(service, tenant, {
      lifecycle: "won",
      filter: "owed",
      today: TODAY,
      timeZone: TIME_ZONE,
      owedContactIds: result.data.owedContactIds,
    });
    assert.equal(owed.ok, true, owed.ok ? "" : owed.error.message);
    if (owed.ok) assert.deepEqual(owed.data.map((row) => row.id).sort(), [first, second].sort());
    const owedCount = await countContacts(service, tenant, {
      lifecycle: "won",
      filter: "owed",
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    assert.equal(owedCount.ok, true);
    if (owedCount.ok) assert.equal(owedCount.data, 2, "the reader resolves owing contacts itself");

    const otherTenant = await getContactsStripSummary(service, other, {
      today: TODAY,
      timeZone: "UTC",
    });
    assert.equal(otherTenant.ok, true);
    if (otherTenant.ok) assert.equal(otherTenant.data.owed[0]?.owedCents, 9000, "other tenant is isolated");
  });

  test("a tenant with no contacts shows zero numbers", async () => {
    const tenant = await makeTenant("empty");
    const result = await getContactsStripSummary(service, tenant, {
      today: TODAY,
      timeZone: TIME_ZONE,
    });
    assert.equal(result.ok, true, result.ok ? "" : result.error.message);
    if (!result.ok) return;
    assert.equal(result.data.contactCount, 0);
    assert.equal(result.data.companyCount, 0);
    assert.equal(result.data.newCount, 0);
    assert.equal(result.data.noTagCount, 0);
    assert.deepEqual(result.data.owed, []);
    assert.equal(result.data.changeLine, "Same as the 30 days before");
  });
}
