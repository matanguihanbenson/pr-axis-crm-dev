import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The company overview: money totals, upcoming visits, open tasks and owner
 * activity for one company, plus the header facts and empty states. Pure
 * helpers and source checks run without a database; the read checks run when
 * the Supabase environment is set.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const {
  COMPANY_OVERVIEW_EMPTY,
  getCompanyOverview,
} = await import("@/lib/db/company-overview");
const {
  companyDomain,
  companyIndustry,
  companyOwner,
  getCompanyContent,
} = await import("@/lib/db/company-content");
const { ARTICLES } = await import("@/lib/guides-content");

const ENABLED = ["core_crm", "appointment", "booking_page", "instant_reply"];
const TIME_ZONE = "UTC";
const NOW = new Date("2026-12-20T00:00:00.000Z");
const TODAY = "2026-12-20";
const YEAR = "2026";
const LAST_YEAR = "2025";

function token() {
  return randomUUID().replace(/-/g, "").repeat(2);
}

test("header facts read domain, industry and owner from real fields", () => {
  assert.equal(companyDomain("https://www.Full.example.com/path?x=1"), "full.example.com");
  assert.equal(companyDomain("full.example.com"), "full.example.com");
  assert.equal(companyDomain(null, "ana@biz.example"), "biz.example");
  assert.equal(companyDomain("not a valid host name", "ana@fallback.example"), "fallback.example");
  assert.equal(companyDomain(null, null), null);

  assert.equal(companyIndustry({}, [{}, { industry: "Plumbing" }]), "Plumbing");
  assert.equal(companyIndustry({ industry: "Dental" }, [{ industry: "Plumbing" }]), "Dental");
  assert.equal(companyIndustry({}, [{}, { sector: "Roofing" }]), "Roofing");
  assert.equal(companyIndustry({}, [{}, {}]), null);

  assert.equal(
    companyOwner([
      { name: "Ben Cruz", jobTitle: null },
      { name: "Ana Reyes", jobTitle: "Owner" },
    ]),
    "Ana Reyes",
  );
  assert.equal(companyOwner([{ name: "Ben Cruz", jobTitle: "Manager" }]), null);
  assert.equal(companyOwner([{ name: "Ana Reyes", jobTitle: "owner" }]), "Ana Reyes");
});

test("the overview empty lines are plain sentences", () => {
  const sentences = Object.values(COMPANY_OVERVIEW_EMPTY);
  assert.equal(sentences.length, 6);
  for (const sentence of sentences) {
    assert.ok(sentence.endsWith("."), `plain sentence: ${sentence}`);
    assert.ok(!sentence.includes("—"), "no em dash in the empty state");
  }
});

test("the company page uses the new sections, actions and rules", () => {
  const page = readFileSync("app/(client)/companies/[id]/page.tsx", "utf8");
  const header = readFileSync("components/client/company/CompanyHeaderCard.tsx", "utf8");
  const cards = readFileSync("components/client/company/CompanyOverviewCards.tsx", "utf8");
  const blocks = readFileSync("components/client/company/CompanyContentBlocks.tsx", "utf8");
  const query = readFileSync("lib/db/company-overview.ts", "utf8");

  assert.match(page, /getCompanyOverview\(supabase, tenantId, id, \{/);
  assert.match(page, /<CompanyOverviewCards/);
  assert.match(page, /role === "client_admin"/);
  assert.match(page, /href="\/quotes\/new"/);
  assert.match(page, /href="\/quotes\?status=accepted"/);
  assert.match(page, /href="\/calendar\?new=1"/);
  assert.match(page, /New quote/);
  assert.match(page, /New invoice/);
  assert.match(page, /Book a visit/);
  assert.match(page, /min-h-11/);
  assert.match(header, /\["Domain", facts\.domain \?\? "No domain"\]/);
  assert.match(header, /\["Industry", facts\.industry \?\? "No industry"\]/);
  assert.match(header, /\["Owner", facts\.owner \?\? "No owner"\]/);
  assert.match(header, /\["Created", formatDate\(company\.createdAt, timeZone\)\]/);
  assert.match(cards, /title={COMPANY_MONEY\.title}/);
  assert.match(cards, /title="Work"/);
  assert.match(cards, /title="Activity"/);
  assert.match(cards, /COMPANY_MONEY\.openQuotes/);
  assert.match(cards, /COMPANY_MONEY\.stillOwed/);
  assert.match(cards, /COMPANY_MONEY\.oldestLate/);
  assert.match(cards, /oldestLateWords\(money\.oldestLateDays\)/);
  assert.match(cards, /lastSpokeWords\(overview\.lastActivityAt, now\)/);
  assert.match(page, /<CompanyDocumentsCard documents={documents\.data} \/>/);
  assert.match(page, /listCompanyDocuments\(supabase, tenantId, id, \{/);
  assert.match(cards, /COMPANY_MONEY\.paidThisYear/);
  assert.match(cards, /Upcoming visits/);
  assert.match(cards, /Open tasks/);
  assert.match(cards, /COMPANY_OVERVIEW_EMPTY\.quotes/);
  assert.match(cards, /COMPANY_MONEY\.nothingOwed/);
  assert.match(cards, /COMPANY_MONEY\.noPayment/);
  assert.match(cards, /COMPANY_OVERVIEW_EMPTY\.visits/);
  assert.match(cards, /COMPANY_OVERVIEW_EMPTY\.tasks/);
  assert.match(cards, /COMPANY_OVERVIEW_EMPTY\.activity/);
  assert.doesNotMatch(cards, /shadow-/);
  assert.match(blocks, /title="Related people"/);
  assert.match(blocks, /person\.jobTitle \?\? "No role"/);
  assert.match(blocks, /person\.email \?\? "No email"/);
  assert.match(query, /\.eq\("tenant_id", tenantId\)/);
  assert.match(query, /\.eq\("company_id", companyId\)/);
  assert.match(query, /\.in\("contact_id", contactIds\)/);

  const article = ARTICLES.find(
    (entry) => entry.topic === "contacts-companies" && entry.slug === "the-company-page",
  );
  assert.ok(article, "the company help article exists");
  assert.ok(article.steps.length >= 8, "the help article has numbered steps");
  assert.match(article.source, /D-521/);
  assert.ok(article.labels.includes("Domain"));
  assert.ok(article.labels.includes("Related people"));
  assert.ok(article.labels.includes("Paid this year"));
  assert.ok(article.labels.includes("Open tasks"));
  assert.ok(article.labels.includes("New invoice"));
  assert.ok(article.routes.includes("/quotes/new"));
  assert.ok(article.routes.includes("/tasks"));
  assert.ok(article.routes.includes("/activity"));
});

if (!url || !serviceKey) {
  test.skip("company overview database checks need the Supabase environment", () => {});
} else {
  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const stamp = Date.now();
  const FULL_NAME = `Overview Co ${stamp}`;

  let tenantA;
  let tenantB;
  let fullCompany;
  let emptyCompany;
  let otherCompany;
  let ana;
  let ben;
  let outside;
  let otherPerson;
  let serviceA;
  let quoteSent;
  let visitOne;
  let visitTwo;
  let taskContact;
  let taskCompany;
  let taskBoth;
  let taskLater;

  async function makeTenant(label) {
    const row = await service
      .from("tenants")
      .insert({
        business_name: `Company overview QA ${label} ${stamp}`,
        slug: `company-overview-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        phone_number: `+1777${String(stamp).slice(-5)}${label === "a" ? "1" : "2"}`,
        timezone: TIME_ZONE,
        currency_code: "USD",
        a2p_status: "not_required",
      })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  }

  async function makeCompany(tenantId, name, extra = {}) {
    const row = await service
      .from("companies")
      .insert({ tenant_id: tenantId, name, ...extra })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  }

  async function makePerson(tenantId, name, suffix, extra = {}) {
    const row = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone: `+1888${String(stamp).slice(-5)}${suffix}`,
        source: "manual",
        lifecycle: "lead",
        custom_fields: {},
        ...extra,
      })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  }

  async function makeQuote(tenantId, contactId, number, status, extra = {}, lines = []) {
    const row = await service
      .from("quotes")
      .insert({
        tenant_id: tenantId,
        contact_id: contactId,
        number,
        title: `Quote ${number}`,
        status,
        ...extra,
      })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    if (lines.length) {
      const inserted = await service.from("quote_lines").insert(
        lines.map((line, index) => ({
          quote_id: row.data.id,
          description: "Work",
          quantity: line.quantity,
          unit_price_cents: line.unitPriceCents,
          position: index,
        })),
      );
      assert.equal(inserted.error, null, String(inserted.error));
    }
    return row.data.id;
  }

  async function makeInvoice(tenantId, number, input) {
    const row = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        number,
        issue_date: "2026-12-01",
        due_date: "2026-12-15",
        currency: "USD",
        token: token(),
        ...input,
      })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  }

  async function addPayment(tenantId, invoiceId, amountCents, paidOn) {
    const row = await service.from("customer_invoice_payments").insert({
      tenant_id: tenantId,
      invoice_id: invoiceId,
      amount_cents: amountCents,
      paid_on: paidOn,
      method: "cash",
    });
    assert.equal(row.error, null, String(row.error));
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");

    fullCompany = await makeCompany(tenantA, FULL_NAME, {
      website: "https://www.full.example.com/path",
      email: `info.${stamp}@full.example.com`,
    });
    emptyCompany = await makeCompany(tenantA, `Empty Overview Co ${stamp}`);
    otherCompany = await makeCompany(tenantB, `Other Overview Co ${stamp}`, {
      website: "https://other.example.com",
    });

    ana = await makePerson(tenantA, "Ana Reyes", "1", {
      company_id: fullCompany,
      email: `ana.${stamp}@full.example.com`,
      lifecycle: "won",
      won_at: NOW.toISOString(),
      custom_fields: { job_title: "Owner", industry: "Plumbing" },
      tags: ["vip"],
    });
    ben = await makePerson(tenantA, "Ben Cruz", "2", {
      company_id: fullCompany,
      email: null,
      custom_fields: {},
      tags: ["repeat"],
    });
    outside = await makePerson(tenantA, "Outside Person", "3");
    otherPerson = await makePerson(tenantB, "Other Business Person", "4", {
      company_id: otherCompany,
    });

    const svc = await service
      .from("services")
      .insert({ tenant_id: tenantA, name: `Overview service ${stamp}`, price_cents: 5000, length_minutes: 60 })
      .select("id")
      .single();
    assert.equal(svc.error, null, String(svc.error));
    serviceA = svc.data.id;

    quoteSent = await makeQuote(
      tenantA,
      ana,
      `Q-OV-${stamp}-1`,
      "sent",
      { valid_until: "2026-12-31", sent_at: "2026-12-15T10:00:00Z" },
      [{ quantity: 2, unitPriceCents: 5000 }, { quantity: 1, unitPriceCents: 5000 }],
    );
    await makeQuote(
      tenantA,
      ben,
      `Q-OV-${stamp}-2`,
      "draft",
      {},
      [{ quantity: 1, unitPriceCents: 10000 }],
    );
    await makeQuote(
      tenantA,
      ana,
      `Q-OV-${stamp}-3`,
      "sent",
      { valid_until: "2000-01-01" },
      [{ quantity: 1, unitPriceCents: 99900 }],
    );
    await makeQuote(
      tenantA,
      ana,
      `Q-OV-${stamp}-4`,
      "accepted",
      { valid_until: "2026-12-31", decided_at: "2026-12-10T10:00:00Z" },
      [{ quantity: 1, unitPriceCents: 50000 }],
    );
    await makeQuote(
      tenantA,
      outside,
      `Q-OV-${stamp}-5`,
      "sent",
      { valid_until: "2026-12-31" },
      [{ quantity: 1, unitPriceCents: 88800 }],
    );
    await makeQuote(
      tenantB,
      otherPerson,
      `Q-OV-${stamp}-6`,
      "sent",
      { valid_until: "2026-12-31" },
      [{ quantity: 1, unitPriceCents: 77700 }],
    );

    const invSent = await makeInvoice(tenantA, `INV-OV-${stamp}-1`, {
      contact_id: ana,
      state: "sent",
      total_cents: 10000,
      sent_at: "2026-12-02T10:00:00Z",
    });
    await addPayment(tenantA, invSent, 4000, `${YEAR}-01-15`);

    const invCompany = await makeInvoice(tenantA, `INV-OV-${stamp}-2`, {
      company_id: fullCompany,
      state: "sent",
      total_cents: 5000,
      sent_at: "2026-12-03T10:00:00Z",
    });
    assert.ok(invCompany);

    const invPaid = await makeInvoice(tenantA, `INV-OV-${stamp}-3`, {
      contact_id: ben,
      state: "paid",
      total_cents: 20000,
      sent_at: "2026-12-04T10:00:00Z",
      paid_at: "2026-12-08T10:00:00Z",
    });
    await addPayment(tenantA, invPaid, 15000, `${YEAR}-02-10`);
    await addPayment(tenantA, invPaid, 5000, `${LAST_YEAR}-02-10`);

    await makeInvoice(tenantA, `INV-OV-${stamp}-4`, {
      company_id: fullCompany,
      state: "paid",
      total_cents: 7000,
      sent_at: "2026-12-05T10:00:00Z",
      paid_at: "2026-12-09T10:00:00Z",
    });
    await makeInvoice(tenantA, `INV-OV-${stamp}-5`, {
      contact_id: ana,
      state: "paid",
      total_cents: 9000,
      sent_at: `${LAST_YEAR}-12-01T10:00:00Z`,
      paid_at: `${LAST_YEAR}-12-02T10:00:00Z`,
    });
    await makeInvoice(tenantA, `INV-OV-${stamp}-6`, {
      contact_id: ana,
      state: "draft",
      total_cents: 3000,
    });
    await makeInvoice(tenantA, `INV-OV-${stamp}-7`, {
      contact_id: ana,
      state: "void",
      total_cents: 4000,
      sent_at: "2026-12-06T10:00:00Z",
      voided_at: "2026-12-07T10:00:00Z",
    });
    await makeInvoice(tenantB, `INV-OV-${stamp}-8`, {
      company_id: otherCompany,
      state: "sent",
      total_cents: 9999,
      sent_at: "2026-12-02T10:00:00Z",
    });

    const visits = await service
      .from("appointments")
      .insert([
        {
          tenant_id: tenantA,
          contact_id: ana,
          service_id: serviceA,
          title: "Visit one",
          starts_at: "2026-12-20T01:00:00.000Z",
          ends_at: "2026-12-20T02:00:00.000Z",
          status: "booked",
          is_test: false,
        },
        {
          tenant_id: tenantA,
          contact_id: ben,
          title: "Visit two",
          starts_at: "2026-12-20T02:00:00.000Z",
          ends_at: "2026-12-20T03:00:00.000Z",
          status: "confirmed",
          is_test: false,
        },
        {
          tenant_id: tenantA,
          contact_id: ana,
          title: "Past visit",
          starts_at: "2026-12-19T01:00:00.000Z",
          ends_at: "2026-12-19T02:00:00.000Z",
          status: "booked",
          is_test: false,
        },
        {
          tenant_id: tenantA,
          contact_id: ana,
          title: "Cancelled visit",
          starts_at: "2026-12-20T03:00:00.000Z",
          ends_at: "2026-12-20T04:00:00.000Z",
          status: "cancelled",
          is_test: false,
        },
        {
          tenant_id: tenantA,
          contact_id: ana,
          title: "Test visit",
          starts_at: "2026-12-20T04:00:00.000Z",
          ends_at: "2026-12-20T05:00:00.000Z",
          status: "booked",
          is_test: true,
        },
        {
          tenant_id: tenantA,
          contact_id: outside,
          title: "Outside visit",
          starts_at: "2026-12-20T01:30:00.000Z",
          ends_at: "2026-12-20T02:30:00.000Z",
          status: "booked",
          is_test: false,
        },
        {
          tenant_id: tenantB,
          contact_id: otherPerson,
          title: "Other visit",
          starts_at: "2026-12-20T01:30:00.000Z",
          ends_at: "2026-12-20T02:30:00.000Z",
          status: "booked",
          is_test: false,
        },
      ])
      .select("id, title");
    assert.equal(visits.error, null, String(visits.error));
    visitOne = visits.data.find((row) => row.title === "Visit one").id;
    visitTwo = visits.data.find((row) => row.title === "Visit two").id;

    const tasks = await service
      .from("tasks")
      .insert([
        { tenant_id: tenantA, contact_id: ana, title: "Task for contact", due_date: "2026-12-20", status: "open" },
        { tenant_id: tenantA, company_id: fullCompany, title: "Task for company", due_date: "2026-12-21", status: "open" },
        { tenant_id: tenantA, company_id: fullCompany, contact_id: ana, title: "Task on both", due_date: "2026-12-22", status: "open" },
        { tenant_id: tenantA, company_id: fullCompany, title: "Later task", due_date: "2026-12-23", status: "open" },
        { tenant_id: tenantA, company_id: fullCompany, title: "Done task", due_date: "2026-12-19", status: "done", done_at: "2026-12-19T10:00:00Z" },
        { tenant_id: tenantA, contact_id: outside, title: "Outside task", due_date: "2026-12-19", status: "open" },
        { tenant_id: tenantB, company_id: otherCompany, title: "Other task", due_date: "2026-12-19", status: "open" },
      ])
      .select("id, title");
    assert.equal(tasks.error, null, String(tasks.error));
    taskContact = tasks.data.find((row) => row.title === "Task for contact").id;
    taskCompany = tasks.data.find((row) => row.title === "Task for company").id;
    taskBoth = tasks.data.find((row) => row.title === "Task on both").id;
    taskLater = tasks.data.find((row) => row.title === "Later task").id;

    const activity = await service.from("activity_log").insert([
      {
        tenant_id: tenantA,
        actor_name: "Owner One",
        action: "company.updated",
        target_type: "company",
        target_label: FULL_NAME,
        created_at: "2026-12-19T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Owner Two",
        action: "company.created",
        target_type: "company",
        target_label: FULL_NAME,
        created_at: "2026-12-18T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Owner Three",
        action: "company.updated",
        target_type: "company",
        target_label: FULL_NAME,
        created_at: "2026-12-17T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Owner Four",
        action: "company.updated",
        target_type: "company",
        target_label: FULL_NAME,
        created_at: "2026-12-16T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Owner Five",
        action: "company.updated",
        target_type: "company",
        target_label: FULL_NAME,
        created_at: "2026-12-15T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Owner Six",
        action: "company.updated",
        target_type: "company",
        target_label: FULL_NAME,
        created_at: "2026-12-14T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Other Label",
        action: "company.updated",
        target_type: "company",
        target_label: "Another Company",
        created_at: "2026-12-20T11:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Contact Actor",
        action: "contact.updated",
        target_type: "contact",
        target_label: FULL_NAME,
        created_at: "2026-12-20T12:00:00.000Z",
      },
      {
        tenant_id: tenantB,
        actor_name: "Other Business",
        action: "company.updated",
        target_type: "company",
        target_label: FULL_NAME,
        created_at: "2026-12-20T13:00:00.000Z",
      },
    ]);
    assert.equal(activity.error, null, String(activity.error));
  });

  afterAll(async () => {
    for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
      await service.from("audit_log").delete().eq("tenant_id", tenantId);
      await service.from("tenants").delete().eq("id", tenantId);
    }
  });

  function options(extra = {}) {
    return {
      timeZone: TIME_ZONE,
      today: TODAY,
      now: NOW,
      currency: "USD",
      bookingDetailsAvailable: true,
      includeActivity: true,
      features: { hasQuotes: true, hasTasks: true, hasCalendar: true },
      ...extra,
    };
  }

  test("the company header facts and related person email load from real rows", async () => {
    const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, TIME_ZONE, "USD", NOW);
    assert.equal(page.ok, true, JSON.stringify(page.error?.detail ?? page.error));
    if (!page.ok || !page.data) return;
    assert.equal(page.data.header.domain, "full.example.com");
    assert.equal(page.data.header.industry, "Plumbing");
    assert.equal(page.data.header.owner, "Ana Reyes");
    const person = page.data.people.find((entry) => entry.name === "Ana Reyes");
    assert.equal(person.email, `ana.${stamp}@full.example.com`);
    const other = page.data.people.find((entry) => entry.name === "Ben Cruz");
    assert.equal(other.email, null);
  });

  test("money totals count open quotes, unpaid invoices and recorded payments this year", async () => {
    const result = await getCompanyOverview(service, tenantA, fullCompany, options());
    assert.equal(result.ok, true, JSON.stringify(result.error?.detail ?? result.error));
    if (!result.ok) return;
    const money = result.data.money;
    assert.equal(money.quoteCount, 2);
    assert.equal(money.quoteValueCents, 25000);
    assert.equal(money.unpaidInvoiceCount, 2);
    assert.equal(money.unpaidInvoiceCents, 11000);
    assert.equal(money.paidThisYearCents, 19000);
    assert.equal(money.oldestLateDays, 5);
    assert.equal(money.currency, "USD");
    assert.equal(result.data.lastActivityAt, null);
    assert.ok(quoteSent);
  });

  test("the recent document list reads five newest invoices and quotes for this company", async () => {
    const { listCompanyDocuments } = await import("@/lib/db/company-documents");
    const result = await listCompanyDocuments(service, tenantA, fullCompany, {
      today: TODAY,
      timeZone: TIME_ZONE,
      currency: "USD",
    });
    assert.equal(result.ok, true, JSON.stringify(result.error?.detail ?? result.error));
    if (!result.ok) return;
    const documents = result.data;
    assert.ok(documents.length > 0 && documents.length <= 5);
    const numbers = documents.map((document) => document.number);
    assert.equal(numbers.includes(`Q-OV-${stamp}-5`), false);
    assert.equal(numbers.includes(`Q-OV-${stamp}-6`), false);
    for (const document of documents) {
      assert.ok(document.number.length > 0);
      assert.ok(document.dateLabel.length > 0);
      assert.ok(document.amountWords.includes("$"), document.amountWords);
      assert.ok(document.stateWords.length > 0);
      assert.equal(
        document.href,
        document.kind === "invoice" ? `/invoices/${document.id}` : `/quotes/${document.id}`,
      );
    }

    const other = await listCompanyDocuments(service, tenantA, otherCompany, {
      today: TODAY,
      timeZone: TIME_ZONE,
      currency: "USD",
    });
    assert.equal(other.ok, true);
    if (other.ok) assert.deepEqual(other.data, []);
  });

  test("the company money words are plain and exact", async () => {
    const { COMPANY_MONEY, lastSpokeWords, oldestLateWords } = await import("@/lib/company-money");
    assert.equal(COMPANY_MONEY.title, "Money with this company");
    const at = new Date("2026-12-20T12:00:00Z");
    assert.equal(lastSpokeWords(null, at), "No contact yet");
    assert.equal(lastSpokeWords("2026-12-20T09:00:00Z", at), "Last spoke today");
    assert.equal(lastSpokeWords("2026-12-19T12:00:00Z", at), "Last spoke yesterday");
    assert.equal(lastSpokeWords("2026-12-17T12:00:00Z", at), "Last spoke 3 days ago");
    assert.equal(oldestLateWords(null), "Nothing is late.");
    assert.equal(oldestLateWords(1), "1 day late");
    assert.equal(oldestLateWords(12), "12 days late");
  });

  test("work lists only this company's upcoming visits and open tasks with links and dates", async () => {
    const result = await getCompanyOverview(service, tenantA, fullCompany, options());
    assert.equal(result.ok, true, JSON.stringify(result.error?.detail ?? result.error));
    if (!result.ok) return;
    const { visits, tasks } = result.data;

    assert.deepEqual(visits.map((visit) => visit.id), [visitOne, visitTwo]);
    assert.equal(visits[0].day, "Dec 20, 2026");
    assert.equal(visits[0].time, "1:00 AM");
    assert.equal(visits[0].serviceName, `Overview service ${stamp}`);
    assert.equal(visits[0].href, `/booking/details/${visitOne}`);
    assert.equal(visits[1].serviceName, "Visit two");
    assert.equal(visits[1].href, `/booking/details/${visitTwo}`);
    assert.equal(JSON.stringify(visits).includes("Outside visit"), false);
    assert.equal(JSON.stringify(visits).includes("Test visit"), false);

    assert.deepEqual(
      tasks.map((task) => task.id),
      [taskContact, taskCompany, taskBoth, taskLater],
    );
    assert.equal(tasks[0].dueWords, "Due today");
    assert.equal(tasks[0].dueLabel, "Dec 20, 2026");
    assert.equal(tasks[0].href, `/tasks/${taskContact}`);
    assert.equal(tasks[1].dueWords, "Tomorrow");
    assert.equal(tasks[1].dueLabel, "Dec 21, 2026");
    assert.equal(tasks[2].href, `/tasks/${taskBoth}`);
    assert.equal(tasks[3].dueLabel, "Dec 23, 2026");
    assert.equal(new Set(tasks.map((task) => task.id)).size, tasks.length);
    assert.equal(JSON.stringify(tasks).includes("Outside task"), false);
    assert.equal(JSON.stringify(tasks).includes("Done task"), false);
  });

  test("activity shows the last five company log entries and nothing else", async () => {
    const result = await getCompanyOverview(service, tenantA, fullCompany, options());
    assert.equal(result.ok, true, JSON.stringify(result.error?.detail ?? result.error));
    if (!result.ok) return;
    const { activity } = result.data;
    assert.equal(activity.length, 5);
    assert.deepEqual(
      activity.map((entry) => entry.sentence),
      [
        `Owner One updated company ${FULL_NAME}.`,
        `Owner Two created company ${FULL_NAME}.`,
        `Owner Three updated company ${FULL_NAME}.`,
        `Owner Four updated company ${FULL_NAME}.`,
        `Owner Five updated company ${FULL_NAME}.`,
      ],
    );
    for (let index = 1; index < activity.length; index += 1) {
      assert.ok(Date.parse(activity[index - 1].at) >= Date.parse(activity[index].at));
    }
    const text = JSON.stringify(activity);
    assert.equal(text.includes("Owner Six"), false);
    assert.equal(text.includes("Another Company"), false);
    assert.equal(text.includes("Contact Actor"), false);
    assert.equal(text.includes("Other Business"), false);
  });

  test("a company with nothing shows zeros and every empty line", async () => {
    const result = await getCompanyOverview(service, tenantA, emptyCompany, options());
    assert.equal(result.ok, true, JSON.stringify(result.error?.detail ?? result.error));
    if (!result.ok) return;
    assert.deepEqual(result.data, {
      money: {
        quoteCount: 0,
        quoteValueCents: 0,
        unpaidInvoiceCount: 0,
        unpaidInvoiceCents: 0,
        oldestLateDays: null,
        paidThisYearCents: 0,
        currency: "USD",
      },
      lastActivityAt: null,
      visits: [],
      tasks: [],
      activity: [],
    });
  });

  test("another business's company returns the empty overview and never leaks rows", async () => {
    const crossedIntoA = await getCompanyOverview(service, tenantA, otherCompany, options());
    assert.equal(crossedIntoA.ok, true);
    if (crossedIntoA.ok) {
      assert.equal(crossedIntoA.data.money.quoteCount, 0);
      assert.equal(crossedIntoA.data.money.unpaidInvoiceCount, 0);
      assert.equal(crossedIntoA.data.money.unpaidInvoiceCents, 0);
      assert.deepEqual(crossedIntoA.data.visits, []);
      assert.deepEqual(crossedIntoA.data.tasks, []);
      assert.deepEqual(crossedIntoA.data.activity, []);
    }

    const crossedIntoB = await getCompanyOverview(service, tenantB, fullCompany, options());
    assert.equal(crossedIntoB.ok, true);
    if (crossedIntoB.ok) {
      assert.equal(crossedIntoB.data.money.quoteCount, 0);
      assert.equal(crossedIntoB.data.money.unpaidInvoiceCount, 0);
      assert.equal(crossedIntoB.data.money.paidThisYearCents, 0);
      assert.deepEqual(crossedIntoB.data.visits, []);
      assert.deepEqual(crossedIntoB.data.tasks, []);
      assert.deepEqual(crossedIntoB.data.activity, []);
    }
  });

  test("feature flags and a staff reader hide their sections", async () => {
    const staff = await getCompanyOverview(
      service,
      tenantA,
      fullCompany,
      options({ includeActivity: false }),
    );
    assert.equal(staff.ok, true);
    if (staff.ok) {
      assert.equal(staff.data.money.quoteCount, 2);
      assert.ok(staff.data.visits.length > 0);
      assert.deepEqual(staff.data.activity, []);
    }

    const disabled = await getCompanyOverview(
      service,
      tenantA,
      fullCompany,
      options({
        includeActivity: false,
        features: { hasQuotes: false, hasTasks: false, hasCalendar: false },
      }),
    );
    assert.equal(disabled.ok, true);
    if (disabled.ok) {
      assert.equal(disabled.data.money.quoteCount, 0);
      assert.equal(disabled.data.money.unpaidInvoiceCount, 0);
      assert.deepEqual(disabled.data.visits, []);
      assert.deepEqual(disabled.data.tasks, []);
      assert.deepEqual(disabled.data.activity, []);
    }
  });
}
