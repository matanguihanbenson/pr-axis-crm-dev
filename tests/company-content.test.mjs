import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The company page content reader: it reads one company of one business with
 * its people, deals, bookings, messages, dates, tags and custom fields; it
 * reads nothing for an id from another business; a message preview stops at
 * the limit; and the open-deal total counts only open deals.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP company content gate: Supabase environment is not set.");
  process.exit(0);
}

const {
  COMPANY_EMPTY,
  getCompanyContent,
  openDealLine,
  openDealTotals,
  previewOf,
} = await import("@/lib/db/company-content");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const FULL = "z".repeat(200);
const ENABLED = ["core_crm", "appointment", "booking_page", "instant_reply"];

let tenantA;
let tenantB;
let pipelineA;
let stageA;
let fullCompany;
let emptyCompany;
let otherCompany;
let fullPeople;

async function makeTenant(label) {
  const tenant = await service
    .from("tenants")
    .insert({
      business_name: `Company content QA ${label} ${stamp}`,
      slug: `company-content-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone: "Asia/Manila",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  return tenant.data.id;
}

async function makeCompany(tenantId, name) {
  const company = await service
    .from("companies")
    .insert({ tenant_id: tenantId, name })
    .select("id")
    .single();
  assert.equal(company.error, null, String(company.error));
  return company.data.id;
}

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");

  const pipeline = await service
    .from("pipelines")
    .select("id")
    .eq("tenant_id", tenantA)
    .eq("is_default", true)
    .single();
  assert.equal(pipeline.error, null, String(pipeline.error));
  pipelineA = pipeline.data.id;
  const stage = await service
    .from("pipeline_stages")
    .insert({ tenant_id: tenantA, pipeline_id: pipelineA, name: "Proposal", position: 0 })
    .select("id")
    .single();
  assert.equal(stage.error, null, String(stage.error));
  stageA = stage.data.id;

  fullCompany = await makeCompany(tenantA, `Full Co ${stamp}`);
  emptyCompany = await makeCompany(tenantA, `Empty Co ${stamp}`);
  otherCompany = await makeCompany(tenantB, `Other Co ${stamp}`);

  const people = await service
    .from("contacts")
    .insert([
      {
        tenant_id: tenantA,
        company_id: fullCompany,
        name: "Ana Reyes",
        phone: `+1555${String(stamp).slice(-5)}1`,
        source: "manual",
        lifecycle: "won",
        won_at: new Date().toISOString(),
        replied: true,
        booked: true,
        no_show: false,
        last_activity_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
        custom_fields: { job_title: "Owner", industry: "Plumbing" },
        tags: ["vip"],
      },
      {
        tenant_id: tenantA,
        company_id: fullCompany,
        name: "Ben Cruz",
        phone: `+1555${String(stamp).slice(-5)}2`,
        source: "manual",
        lifecycle: "lead",
        custom_fields: {},
        replied: false,
        booked: false,
        no_show: false,
        last_activity_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
        tags: ["vip", "repeat"],
      },
      {
        tenant_id: tenantA,
        name: "Outside Person",
        phone: `+1555${String(stamp).slice(-5)}3`,
        source: "manual",
        lifecycle: "lead",
        custom_fields: {},
        replied: false,
        booked: false,
        no_show: false,
        tags: [],
      },
    ])
    .select("id, name");
  assert.equal(people.error, null, String(people.error));
  fullPeople = people.data.filter((row) => row.name !== "Outside Person").map((row) => row.id);

  const other = await service
    .from("contacts")
    .insert({
      tenant_id: tenantB,
      company_id: otherCompany,
      name: "Other Business Person",
      phone: `+1555${String(stamp).slice(-5)}4`,
      source: "manual",
      custom_fields: {},
    })
    .select("id")
    .single();
  assert.equal(other.error, null, String(other.error));

  const deals = await service.from("opportunities").insert([
    {
      tenant_id: tenantA,
      pipeline_id: pipelineA,
      stage_id: stageA,
      contact_id: fullPeople[0],
      title: "Bathroom refit",
      next_action: "Send the quote",
      value_amount: 500,
      value_currency_code: "USD",
      expected_close_date: "2027-01-15",
    },
    {
      tenant_id: tenantA,
      pipeline_id: pipelineA,
      stage_id: stageA,
      contact_id: fullPeople[1],
      title: "Kitchen line",
      next_action: "Follow up",
      value_amount: 3700,
      value_currency_code: "USD",
    },
    {
      tenant_id: tenantA,
      pipeline_id: pipelineA,
      stage_id: stageA,
      contact_id: fullPeople[1],
      title: "Closed job",
      next_action: "None",
      value_amount: 9999,
      value_currency_code: "USD",
      closed_at: new Date().toISOString(),
    },
  ]);
  assert.equal(deals.error, null, String(deals.error));

  const upcoming = new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString();
  const appointments = await service.from("appointments").insert([
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      title: "Visit",
      starts_at: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
      ends_at: new Date(Date.now() - 47 * 60 * 60 * 1000).toISOString(),
      status: "completed",
      is_test: false,
    },
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      title: "Booking: Ana Reyes",
      starts_at: upcoming,
      ends_at: new Date(new Date(upcoming).getTime() + 30 * 60_000).toISOString(),
      status: "booked",
      is_test: false,
      meeting_method: { id: "phone", label: "Phone call", details: "" },
    },
  ]);
  assert.equal(appointments.error, null, String(appointments.error));

  const messages = await service.from("messages").insert([
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      channel: "sms",
      direction: "inbound",
      body: FULL,
      status: "delivered",
      created_at: new Date().toISOString(),
      sent_at: new Date().toISOString(),
    },
    {
      tenant_id: tenantA,
      contact_id: fullPeople[1],
      channel: "sms",
      direction: "outbound",
      body: "See you Tuesday.",
      status: "sent",
      created_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      sent_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    },
  ]);
  assert.equal(messages.error, null, String(messages.error));
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
});

test("the page reads only this business's company", async () => {
  const mine = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila");
  assert.equal(mine.ok, true, JSON.stringify(mine.error?.detail ?? mine.error));
  assert.equal(mine.data?.company.name, `Full Co ${stamp}`);

  const crossed = await getCompanyContent(service, tenantA, otherCompany, ENABLED, "Asia/Manila");
  assert.equal(crossed.ok, true);
  assert.equal(crossed.data, null);
});

test("a company id from another business reads nothing", async () => {
  const reversed = await getCompanyContent(service, tenantB, fullCompany, ENABLED, "Asia/Manila");
  assert.equal(reversed.ok, true);
  assert.equal(reversed.data, null);

  const unknown = await getCompanyContent(service, tenantA, crypto.randomUUID(), ENABLED, "Asia/Manila");
  assert.equal(unknown.ok, true);
  assert.equal(unknown.data, null);
});

test("a company with people, deals, bookings and messages shows all of them", async () => {
  const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila");
  assert.equal(page.ok, true, JSON.stringify(page.error?.detail ?? page.error));
  const data = page.data;

  assert.equal(data.people.length, 2);
  const ana = data.people.find((person) => person.name === "Ana Reyes");
  assert.equal(ana.jobTitle, "Owner");
  assert.deepEqual(ana.marks, ["Won", "Replied"]);
  const ben = data.people.find((person) => person.name === "Ben Cruz");
  assert.equal(ben.jobTitle, null);
  assert.equal(ben.marks.length, 2);
  assert.ok(ben.href.startsWith("/leads/"), ben.href);
  assert.ok(ana.href.startsWith("/contacts/"), ana.href);

  assert.equal(data.deals.length, 3);
  assert.equal(data.deals.find((deal) => deal.title === "Bathroom refit").stage, "Proposal");
  assert.equal(data.deals.find((deal) => deal.title === "Bathroom refit").expectedClose, "2027-01-15");
  assert.equal(data.openLine, "2 open deals, $4,200 in total");

  assert.equal(data.bookings.total, 2);
  assert.equal(data.bookings.upcoming, 1);
  assert.equal(data.bookings.next.method, "Phone call");
  assert.match(data.bookings.next.until, /Today|Tomorrow|In \d+ days/);

  assert.equal(data.messages.length, 2);
  assert.equal(data.messages[0].who, "Ana Reyes");
  assert.equal(data.messages[0].direction, "inbound");

  assert.ok(data.about.createdAt);
  assert.deepEqual(data.about.tags.toSorted(), ["repeat", "vip"]);
  assert.ok(data.about.customFields.some((field) => field.key === "industry" && field.person === "Ana Reyes"));
  assert.ok(data.about.lastActivityAt);
});

test("a company with nothing shows every empty state", async () => {
  const page = await getCompanyContent(service, tenantA, emptyCompany, ENABLED, "Asia/Manila");
  assert.equal(page.ok, true, JSON.stringify(page.error?.detail ?? page.error));
  const data = page.data;
  assert.deepEqual(data.people, []);
  assert.deepEqual(data.deals, []);
  assert.equal(data.openLine, null);
  assert.equal(data.bookings.total, 0);
  assert.equal(data.bookings.upcoming, 0);
  assert.equal(data.bookings.next, null);
  assert.deepEqual(data.messages, []);
  assert.deepEqual(data.about.tags, []);
  assert.deepEqual(data.about.customFields, []);

  const sentences = Object.values(COMPANY_EMPTY);
  assert.equal(sentences.length, 5);
  for (const sentence of sentences) {
    assert.ok(sentence.endsWith("."), `plain sentence: ${sentence}`);
    assert.ok(!sentence.includes("—"), "no em dash in the empty state");
  }
});

test("the message preview cuts at the limit and carries no full body", async () => {
  assert.equal(previewOf("short note").length, 10);
  const long = previewOf(FULL);
  assert.ok(long.length <= 80, `preview is ${long.length} characters`);
  assert.ok(long.endsWith("…"));

  const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila");
  const message = page.data.messages[0];
  assert.ok(message.preview.length <= 80);
  assert.equal("body" in message, false, "the body does not leave the reader");
  assert.equal(JSON.stringify(page.data).includes(FULL), false);
});

test("the open-deal total counts only open deals and adds them correctly", async () => {
  const rows = [
    { closed: false, amount: 500, currency: "USD" },
    { closed: false, amount: 3700, currency: "USD" },
    { closed: true, amount: 9999, currency: "USD" },
    { closed: false, amount: null, currency: null },
  ];
  assert.deepEqual(openDealTotals(rows), [{ currency: "USD", amount: 4200 }]);
  assert.equal(openDealLine(2, [{ currency: "USD", amount: 4200 }]), "2 open deals, $4,200 in total");
  assert.equal(openDealLine(1, [{ currency: "USD", amount: 4200 }]), "1 open deal, $4,200 in total");
  assert.equal(openDealLine(0, []), null);
  assert.equal(
    openDealLine(2, [{ currency: "USD", amount: 100 }, { currency: "PHP", amount: 2000 }]),
    "2 open deals, $100 + ₱2,000 in total",
  );
});
