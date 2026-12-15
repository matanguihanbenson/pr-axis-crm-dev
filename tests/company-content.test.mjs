import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The company page content reader: it reads one company of one business with
 * its people, quotes, quote sums, recent events, deals, bookings, messages,
 * dates, tags and custom fields; it reads nothing for an id from another
 * business; and the quote list filter holds to one company.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP company content gate: Supabase environment is not set.");
  process.exit(0);
}

const {
  COMPANY_EMPTY,
  customerSinceWords,
  getCompanyContent,
  openDealLine,
  openDealTotals,
  previewOf,
  quoteValueWords,
} = await import("@/lib/db/company-content");
const { listQuotes, todayIn } = await import("@/lib/db/quotes");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const FULL = "z".repeat(200);
const ENABLED = ["core_crm", "appointment", "booking_page", "instant_reply"];
const NOW = new Date();
const hour = (offset) => new Date(NOW.getTime() + offset * 3_600_000).toISOString();
const day = (offset) => new Date(NOW.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
const currentYear = Number(todayIn("Asia/Manila", NOW).slice(0, 4));

let tenantA;
let tenantB;
let pipelineA;
let stageA;
let fullCompany;
let emptyCompany;
let otherCompany;
let fullPeople;
let outsidePerson;
let otherPerson;
let anaUpcoming;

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
      currency_code: label === "a" ? "PHP" : "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  return tenant.data.id;
}

async function makeCompany(tenantId, name, createdAt) {
  const company = await service
    .from("companies")
    .insert({ tenant_id: tenantId, name, ...(createdAt ? { created_at: createdAt } : {}) })
    .select("id")
    .single();
  assert.equal(company.error, null, String(company.error));
  return company.data.id;
}

async function makeQuote(quote, lines) {
  const made = await service
    .from("quotes")
    .insert(quote)
    .select("id, number")
    .single();
  assert.equal(made.error, null, String(made.error));
  if (lines.length) {
    const inserted = await service.from("quote_lines").insert(
      lines.map((line, index) => ({
        quote_id: made.data.id,
        description: line.description ?? "Work",
        quantity: line.quantity,
        unit_price_cents: line.unitPriceCents,
        position: index,
      })),
    );
    assert.equal(inserted.error, null, String(inserted.error));
  }
  return made.data;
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

  fullCompany = await makeCompany(tenantA, `Full Co ${stamp}`, "2025-03-03T12:00:00Z");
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
        email: `ana-${stamp}@example.com`,
        source: "manual",
        lifecycle: "won",
        won_at: new Date().toISOString(),
        replied: true,
        booked: true,
        no_show: false,
        created_at: hour(-30),
        last_activity_at: hour(-2),
        custom_fields: { job_title: "Owner", industry: "Plumbing" },
        tags: ["vip"],
      },
      {
        tenant_id: tenantA,
        company_id: fullCompany,
        name: "Ben Cruz",
        phone: `+1555${String(stamp).slice(-5)}2`,
        email: null,
        source: "manual",
        lifecycle: "lead",
        created_at: hour(-5),
        custom_fields: {},
        replied: false,
        booked: false,
        no_show: false,
        last_activity_at: hour(-120),
        tags: ["vip", "repeat"],
      },
      {
        tenant_id: tenantA,
        name: "Outside Person",
        phone: `+1555${String(stamp).slice(-5)}3`,
        source: "manual",
        lifecycle: "lead",
        created_at: hour(-2.5),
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
  outsidePerson = people.data.find((row) => row.name === "Outside Person").id;

  const other = await service
    .from("contacts")
    .insert({
      tenant_id: tenantB,
      company_id: otherCompany,
      name: "Other Business Person",
      phone: `+1555${String(stamp).slice(-5)}4`,
      source: "manual",
      created_at: hour(-2.6),
      custom_fields: {},
    })
    .select("id")
    .single();
  assert.equal(other.error, null, String(other.error));
  otherPerson = other.data.id;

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

  const futureDay = day(10);
  anaUpcoming = hour(26);
  const farFuture = hour(260);
  const appointments = await service.from("appointments").insert([
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      title: "Visit",
      starts_at: hour(-4),
      ends_at: hour(-3.5),
      created_at: hour(-20),
      status: "completed",
      is_test: false,
    },
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      title: "Booking: Ana Reyes",
      starts_at: anaUpcoming,
      ends_at: new Date(new Date(anaUpcoming).getTime() + 30 * 60_000).toISOString(),
      created_at: hour(-3),
      status: "booked",
      is_test: false,
      meeting_method: { id: "phone", label: "Phone call", details: "" },
    },
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      title: "Later visit",
      starts_at: farFuture,
      ends_at: new Date(new Date(farFuture).getTime() + 30 * 60_000).toISOString(),
      created_at: hour(-9),
      status: "booked",
      is_test: false,
    },
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      title: "Cancelled visit",
      starts_at: hour(2),
      ends_at: hour(2.5),
      created_at: hour(-10),
      status: "cancelled",
      is_test: false,
    },
    {
      tenant_id: tenantA,
      contact_id: fullPeople[1],
      title: "Past visit",
      starts_at: hour(-24),
      ends_at: hour(-23.5),
      created_at: hour(-25),
      status: "booked",
      is_test: false,
    },
    {
      tenant_id: tenantA,
      contact_id: outsidePerson,
      title: "Outside visit",
      starts_at: hour(1),
      ends_at: hour(1.5),
      created_at: hour(-0.6),
      status: "booked",
      is_test: false,
    },
    {
      tenant_id: tenantB,
      contact_id: otherPerson,
      title: "Other business visit",
      starts_at: hour(1),
      ends_at: hour(1.5),
      created_at: hour(-0.4),
      status: "booked",
      is_test: false,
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
      created_at: hour(-1),
      sent_at: hour(-1),
    },
  ]);
  assert.equal(messages.error, null, String(messages.error));

  await makeQuote(
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      number: "Q-901",
      title: "Brakes and discs",
      status: "sent",
      valid_until: futureDay,
      sent_at: hour(-1),
      created_at: hour(-10),
    },
    [
      { quantity: 2, unitPriceCents: 10000 },
      { quantity: 1, unitPriceCents: 5000 },
    ],
  );
  await makeQuote(
    {
      tenant_id: tenantA,
      contact_id: fullPeople[1],
      number: "Q-902",
      title: "Chain and sprocket",
      status: "draft",
      valid_until: null,
      created_at: hour(-11),
    },
    [{ quantity: 1, unitPriceCents: 10000 }],
  );
  await makeQuote(
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      number: "Q-903",
      title: "Old tune",
      status: "sent",
      valid_until: "2000-01-01",
      sent_at: hour(-20),
      created_at: hour(-20),
    },
    [{ quantity: 1, unitPriceCents: 99900 }],
  );
  await makeQuote(
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      number: "Q-904",
      title: "Full service",
      status: "accepted",
      valid_until: futureDay,
      sent_at: hour(-8),
      decided_at: hour(-2),
      created_at: hour(-9),
    },
    [{ quantity: 1, unitPriceCents: 50000 }],
  );
  await makeQuote(
    {
      tenant_id: tenantA,
      contact_id: fullPeople[0],
      number: "Q-905",
      title: "Last year job",
      status: "accepted",
      decided_at: `${currentYear - 1}-06-01T12:00:00Z`,
      sent_at: `${currentYear - 1}-05-30T12:00:00Z`,
      created_at: `${currentYear - 1}-05-29T12:00:00Z`,
    },
    [{ quantity: 1, unitPriceCents: 99900 }],
  );
  await makeQuote(
    {
      tenant_id: tenantA,
      contact_id: fullPeople[1],
      number: "Q-906",
      title: "Declined job",
      status: "declined",
      sent_at: hour(-15),
      decided_at: hour(-12),
      created_at: hour(-16),
    },
    [{ quantity: 1, unitPriceCents: 7700 }],
  );
  await makeQuote(
    {
      tenant_id: tenantA,
      contact_id: outsidePerson,
      number: "Q-907",
      title: "Other company job",
      status: "sent",
      valid_until: futureDay,
      sent_at: hour(-0.5),
      created_at: hour(-0.5),
    },
    [{ quantity: 1, unitPriceCents: 88800 }],
  );
  await makeQuote(
    {
      tenant_id: tenantB,
      contact_id: otherPerson,
      number: "Q-951",
      title: "Other business job",
      status: "sent",
      valid_until: futureDay,
      sent_at: hour(-0.25),
      created_at: hour(-0.25),
    },
    [{ quantity: 1, unitPriceCents: 77700 }],
  );
  for (let index = 0; index < 4; index += 1) {
    await makeQuote(
      {
        tenant_id: tenantA,
        contact_id: fullPeople[index % 2],
        number: `Q-${909 + index}`,
        title: `Draft job ${index + 1}`,
        status: "draft",
        valid_until: null,
        created_at: hour(-30 - index),
      },
      [{ quantity: 1, unitPriceCents: 1000 }],
    );
  }
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
});

test("the page reads only this business's company", async () => {
  const mine = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila", "PHP");
  assert.equal(mine.ok, true, JSON.stringify(mine.error?.detail ?? mine.error));
  assert.equal(mine.data?.company.name, `Full Co ${stamp}`);

  const crossed = await getCompanyContent(service, tenantA, otherCompany, ENABLED, "Asia/Manila", "PHP");
  assert.equal(crossed.ok, true);
  assert.equal(crossed.data, null);
});

test("a company id from another business reads nothing", async () => {
  const reversed = await getCompanyContent(service, tenantB, fullCompany, ENABLED, "Asia/Manila", "USD");
  assert.equal(reversed.ok, true);
  assert.equal(reversed.data, null);

  const unknown = await getCompanyContent(service, tenantA, crypto.randomUUID(), ENABLED, "Asia/Manila", "PHP");
  assert.equal(unknown.ok, true);
  assert.equal(unknown.data, null);
});

test("the header line says how long this company has been a customer", async () => {
  const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila", "PHP");
  assert.equal(page.ok, true, JSON.stringify(page.error?.detail ?? page.error));
  assert.equal(customerSinceWords(page.data.company.created_at, "Asia/Manila"), "A customer since 3 March.");
});

test("a company with people, deals, bookings and messages shows all of them", async () => {
  const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila", "PHP");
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

  assert.equal(data.bookings.total, 4);
  assert.equal(data.bookings.upcoming, 2);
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

test("each person shows a role, one way to reach them and the nearest coming visit", async () => {
  const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila", "PHP");
  assert.equal(page.ok, true, JSON.stringify(page.error?.detail ?? page.error));
  const people = page.data.people;
  assert.equal(people.length, 2);

  const ana = people.find((person) => person.name === "Ana Reyes");
  const ben = people.find((person) => person.name === "Ben Cruz");
  assert.equal(ana.jobTitle, "Owner");
  assert.deepEqual(ana.reach, { kind: "phone", value: `+1555${String(stamp).slice(-5)}1` });
  assert.equal(new Date(ana.nextVisitAt).toISOString(), anaUpcoming);
  assert.deepEqual(ben.reach, { kind: "phone", value: `+1555${String(stamp).slice(-5)}2` });
  assert.equal(ben.nextVisitAt, null);
});

test("open quotes are this company's open quotes, newest first, at most five", async () => {
  const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila", "PHP");
  assert.equal(page.ok, true, JSON.stringify(page.error?.detail ?? page.error));
  const data = page.data;

  assert.equal(data.quotes.length, 5);
  assert.deepEqual(
    data.quotes.map((quote) => quote.number),
    ["Q-901", "Q-902", "Q-909", "Q-910", "Q-911"],
  );
  assert.equal(data.quotes[0].title, "Brakes and discs");
  assert.equal(data.quotes[0].totalCents, 25000);
  assert.equal(data.quotes[0].statusWords, "Sent");
  assert.equal(data.quotes[0].validUntil, day(10));
  assert.equal(data.quotes[1].statusWords, "Draft");
  assert.equal(data.quotes[1].validUntil, null);
  assert.equal(data.quotes.some((quote) => quote.number === "Q-903"), false);
  assert.equal(data.quotes.some((quote) => quote.number === "Q-907"), false);
  assert.equal(data.quotes.some((quote) => quote.number === "Q-951"), false);
});

test("the open-quote value adds only this company's open quotes", async () => {
  const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila", "PHP");
  assert.equal(page.ok, true, JSON.stringify(page.error?.detail ?? page.error));
  assert.equal(page.data.stats.openCount, 6);
  assert.equal(page.data.stats.openValueCents, 39000);
  assert.equal(quoteValueWords(page.data.stats.openValueCents, page.data.stats.currency), "₱390.00");
});

test("the accepted value counts only accepted quotes from this year", async () => {
  const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila", "PHP");
  assert.equal(page.ok, true, JSON.stringify(page.error?.detail ?? page.error));
  assert.equal(page.data.stats.acceptedCount, 1);
  assert.equal(page.data.stats.acceptedValueCents, 50000);
  assert.equal(quoteValueWords(page.data.stats.acceptedValueCents, page.data.stats.currency), "₱500.00");
});

test("the last five events are this company's and come newest first", async () => {
  const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila", "PHP");
  assert.equal(page.ok, true, JSON.stringify(page.error?.detail ?? page.error));
  const events = page.data.recentEvents;
  assert.equal(events.length, 5);
  assert.deepEqual(
    events.map((event) => event.kind),
    ["quote_sent", "quote_answered", "visit_booked", "visit_served", "person_added"],
  );
  assert.deepEqual(
    events.map((event) => event.sentence),
    [
      "Quote Q-901 was sent: Brakes and discs.",
      "Quote Q-904 was accepted: Full service.",
      "Visit booked for Ana Reyes.",
      "Visit served for Ana Reyes.",
      "Ben Cruz was added.",
    ],
  );
  for (let index = 1; index < events.length; index += 1) {
    assert.ok(Date.parse(events[index - 1].at) >= Date.parse(events[index].at));
  }
  const text = JSON.stringify(events);
  assert.equal(text.includes("Outside Person"), false);
  assert.equal(text.includes("Other Business Person"), false);
  assert.equal(text.includes("Q-907"), false);
  assert.equal(text.includes("Q-951"), false);
});

test("a company with nothing shows every empty state", async () => {
  const page = await getCompanyContent(service, tenantA, emptyCompany, ENABLED, "Asia/Manila", "PHP");
  assert.equal(page.ok, true, JSON.stringify(page.error?.detail ?? page.error));
  const data = page.data;
  assert.deepEqual(data.people, []);
  assert.deepEqual(data.quotes, []);
  assert.equal(data.stats.openCount, 0);
  assert.equal(data.stats.openValueCents, 0);
  assert.equal(data.stats.acceptedCount, 0);
  assert.equal(data.stats.acceptedValueCents, 0);
  assert.deepEqual(data.recentEvents, []);
  assert.deepEqual(data.deals, []);
  assert.equal(data.openLine, null);
  assert.equal(data.bookings.total, 0);
  assert.equal(data.bookings.upcoming, 0);
  assert.equal(data.bookings.next, null);
  assert.deepEqual(data.messages, []);
  assert.deepEqual(data.about.tags, []);
  assert.deepEqual(data.about.customFields, []);
  assert.equal(quoteValueWords(data.stats.openValueCents, data.stats.currency), "₱0.00");
  const blocksSource = readFileSync("components/client/company/CompanyContentBlocks.tsx", "utf8");
  assert.doesNotMatch(blocksSource, /Payments are not tracked yet\./);

  const sentences = Object.values(COMPANY_EMPTY);
  assert.equal(sentences.length, 7);
  for (const sentence of sentences) {
    assert.ok(sentence.endsWith("."), `plain sentence: ${sentence}`);
    assert.ok(!sentence.includes("—"), "no em dash in the empty state");
  }
});

test("the quote list filtered to a company returns only its quotes", async () => {
  const today = todayIn("Asia/Manila", NOW);
  const quotes = await listQuotes(service, tenantA, today, {
    companyId: fullCompany,
    timeZone: "Asia/Manila",
  });
  assert.equal(quotes.ok, true, JSON.stringify(quotes.error?.detail ?? quotes.error));
  assert.equal(quotes.total, 10);
  assert.equal(quotes.data.some((quote) => quote.contactName === "Outside Person"), false);
  assert.equal(quotes.data.some((quote) => quote.title === "Other business job"), false);
});

test("the message preview cuts at the limit and carries no full body", async () => {
  assert.equal(previewOf("short note").length, 10);
  const long = previewOf(FULL);
  assert.ok(long.length <= 80, `preview is ${long.length} characters`);
  assert.ok(long.endsWith("…"));

  const page = await getCompanyContent(service, tenantA, fullCompany, ENABLED, "Asia/Manila", "PHP");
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
