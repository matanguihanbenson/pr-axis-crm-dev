import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The contact work summary: quotes, invoices, upcoming visits and open tasks
 * for one person, with counts, money totals, empty lines and strict tenant
 * isolation. Every section is read once for the page.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP contact work test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { CONTACT_WORK_EMPTY, getContactWorkSummary } = await import("@/lib/db/contact-work");
const { quoteTotalWords } = await import("@/lib/quotes-words");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const NOW = new Date("2026-12-20T00:00:00.000Z");
const TODAY = "2026-12-20";
const TIME_ZONE = "UTC";

let tenantA;
let tenantB;
let personA;
let emptyPersonA;
let personB;
let serviceA;
let quoteSent;
let quoteDraft;
let invoiceSent;
let invoicePaid;
let invoiceDraft;
let invoiceVoid;
let visitOne;
let visitTwo;
let visitThree;
let taskOne;
let taskTwo;
let taskThree;

async function makeTenant(label, suffix) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Contact work QA ${label} ${stamp}`,
      slug: `contact-work-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${suffix}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function makePerson(tenantId, name, suffix) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1666${String(stamp).slice(-5)}${suffix}`,
      source: "manual",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function makeService(tenantId, name) {
  const { data, error } = await service
    .from("services")
    .insert({
      tenant_id: tenantId,
      name,
      price_cents: 5000,
      length_minutes: 60,
      is_active: true,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

beforeAll(async () => {
  tenantA = await makeTenant("a", "1");
  tenantB = await makeTenant("b", "2");
  personA = await makePerson(tenantA, "Work Person", "1");
  emptyPersonA = await makePerson(tenantA, "Empty Work Person", "2");
  personB = await makePerson(tenantB, "Other Work Person", "3");
  serviceA = await makeService(tenantA, `Deep clean ${stamp}`);
  const serviceB = await makeService(tenantB, `Other clean ${stamp}`);

  quoteSent = await service
    .from("quotes")
    .insert({
      tenant_id: tenantA,
      contact_id: personA,
      title: "Brake work",
      status: "sent",
      valid_until: "2026-12-31",
      sent_at: "2026-12-15T10:00:00.000Z",
      created_at: "2026-12-15T10:00:00.000Z",
    })
    .select("id, number")
    .single();
  assert.equal(quoteSent.error, null, String(quoteSent.error));
  quoteSent = quoteSent.data;
  const lines = await service.from("quote_lines").insert([
    {
      quote_id: quoteSent.id,
      description: "Brake pads",
      quantity: 2,
      unit_price_cents: 2500,
      position: 0,
    },
    {
      quote_id: quoteSent.id,
      description: "Labour",
      quantity: 1,
      unit_price_cents: 1000,
      position: 1,
    },
  ]);
  assert.equal(lines.error, null, String(lines.error));

  quoteDraft = await service
    .from("quotes")
    .insert({
      tenant_id: tenantA,
      contact_id: personA,
      title: "Tune up",
      status: "draft",
      created_at: "2026-12-16T10:00:00.000Z",
    })
    .select("id, number")
    .single();
  assert.equal(quoteDraft.error, null, String(quoteDraft.error));
  quoteDraft = quoteDraft.data;
  const draftLine = await service.from("quote_lines").insert({
    quote_id: quoteDraft.id,
    description: "Full check",
    quantity: 1,
    unit_price_cents: 10000,
    position: 0,
  });
  assert.equal(draftLine.error, null, String(draftLine.error));

  const invoices = await service
    .from("customer_invoices")
    .insert([
      {
        tenant_id: tenantA,
        contact_id: personA,
        number: `INV-CW-${stamp}-1`,
        issue_date: "2026-12-10",
        due_date: "2026-12-20",
        total_cents: 10000,
        currency: "USD",
        state: "sent",
        sent_at: "2026-12-10T10:00:00.000Z",
        created_at: "2026-12-10T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        number: `INV-CW-${stamp}-2`,
        issue_date: "2026-12-11",
        due_date: "2026-12-21",
        total_cents: 5000,
        currency: "USD",
        state: "paid",
        sent_at: "2026-12-11T10:00:00.000Z",
        paid_at: "2026-12-12T10:00:00.000Z",
        created_at: "2026-12-11T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        number: `INV-CW-${stamp}-3`,
        issue_date: "2026-12-12",
        due_date: "2026-12-22",
        total_cents: 7000,
        currency: "USD",
        state: "draft",
        created_at: "2026-12-12T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        number: `INV-CW-${stamp}-4`,
        issue_date: "2026-12-13",
        due_date: "2026-12-23",
        total_cents: 8000,
        currency: "USD",
        state: "void",
        voided_at: "2026-12-14T10:00:00.000Z",
        created_at: "2026-12-13T10:00:00.000Z",
      },
    ])
    .select("id, number, state, created_at")
    .order("created_at", { ascending: true });
  assert.equal(invoices.error, null, String(invoices.error));
  [invoiceSent, invoicePaid, invoiceDraft, invoiceVoid] = invoices.data;

  const payment = await service.from("customer_invoice_payments").insert({
    tenant_id: tenantA,
    invoice_id: invoiceSent.id,
    amount_cents: 4000,
    paid_on: "2026-12-12",
    method: "cash",
  });
  assert.equal(payment.error, null, String(payment.error));

  const visits = await service
    .from("appointments")
    .insert([
      {
        tenant_id: tenantA,
        contact_id: personA,
        service_id: serviceA,
        title: "Visit one",
        starts_at: "2026-12-20T09:00:00.000Z",
        ends_at: "2026-12-20T10:00:00.000Z",
        status: "booked",
        is_test: false,
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        service_id: serviceA,
        title: "Visit two",
        starts_at: "2026-12-21T10:30:00.000Z",
        ends_at: "2026-12-21T11:30:00.000Z",
        status: "confirmed",
        is_test: false,
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        service_id: serviceA,
        title: "Visit three",
        starts_at: "2026-12-22T11:00:00.000Z",
        ends_at: "2026-12-22T12:00:00.000Z",
        status: "booked",
        is_test: false,
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        service_id: serviceA,
        title: "Visit four",
        starts_at: "2026-12-25T11:00:00.000Z",
        ends_at: "2026-12-25T12:00:00.000Z",
        status: "booked",
        is_test: false,
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        service_id: serviceA,
        title: "Cancelled visit",
        starts_at: "2026-12-20T12:00:00.000Z",
        ends_at: "2026-12-20T13:00:00.000Z",
        status: "cancelled",
        is_test: false,
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        service_id: serviceA,
        title: "Past visit",
        starts_at: "2026-12-19T12:00:00.000Z",
        ends_at: "2026-12-19T13:00:00.000Z",
        status: "booked",
        is_test: false,
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        service_id: serviceA,
        title: "Test visit",
        starts_at: "2026-12-20T13:00:00.000Z",
        ends_at: "2026-12-20T14:00:00.000Z",
        status: "booked",
        is_test: true,
      },
    ])
    .select("id, title, starts_at")
    .order("starts_at", { ascending: true });
  assert.equal(visits.error, null, String(visits.error));
  visitOne = visits.data.find((row) => row.title === "Visit one").id;
  visitTwo = visits.data.find((row) => row.title === "Visit two").id;
  visitThree = visits.data.find((row) => row.title === "Visit three").id;

  const tasks = await service
    .from("tasks")
    .insert([
      { tenant_id: tenantA, contact_id: personA, title: "Two days late", due_date: "2026-12-18", status: "open" },
      { tenant_id: tenantA, contact_id: personA, title: "Due today", due_date: "2026-12-20", status: "open" },
      { tenant_id: tenantA, contact_id: personA, title: "Tomorrow", due_date: "2026-12-21", status: "open" },
      { tenant_id: tenantA, contact_id: personA, title: "Later task", due_date: "2026-12-25", status: "open" },
      {
        tenant_id: tenantA,
        contact_id: personA,
        title: "Done task",
        due_date: "2026-12-19",
        status: "done",
        done_at: "2026-12-19T10:00:00.000Z",
      },
    ])
    .select("id, title, due_date")
    .order("due_date", { ascending: true });
  assert.equal(tasks.error, null, String(tasks.error));
  taskOne = tasks.data.find((row) => row.title === "Two days late").id;
  taskTwo = tasks.data.find((row) => row.title === "Due today").id;
  taskThree = tasks.data.find((row) => row.title === "Tomorrow").id;

  const foreignQuote = await service
    .from("quotes")
    .insert({ tenant_id: tenantB, contact_id: personB, title: "Other business quote" })
    .select("id")
    .single();
  assert.equal(foreignQuote.error, null, String(foreignQuote.error));
  const foreignInvoice = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenantB,
      contact_id: personB,
      number: `INV-CW-${stamp}-B1`,
      issue_date: "2026-12-10",
      due_date: "2026-12-20",
      total_cents: 3000,
      currency: "USD",
      state: "sent",
      created_at: "2026-12-10T10:00:00.000Z",
    })
    .select("id")
    .single();
  assert.equal(foreignInvoice.error, null, String(foreignInvoice.error));
  const foreignVisit = await service
    .from("appointments")
    .insert({
      tenant_id: tenantB,
      contact_id: personB,
      service_id: serviceB,
      title: "Other visit",
      starts_at: "2026-12-21T09:00:00.000Z",
      ends_at: "2026-12-21T10:00:00.000Z",
      status: "booked",
      is_test: false,
    })
    .select("id")
    .single();
  assert.equal(foreignVisit.error, null, String(foreignVisit.error));
  const foreignTask = await service
    .from("tasks")
    .insert({ tenant_id: tenantB, contact_id: personB, title: "Other task", due_date: "2026-12-21", status: "open" })
    .select("id")
    .single();
  assert.equal(foreignTask.error, null, String(foreignTask.error));
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

function options(extra = {}) {
  return {
    timeZone: TIME_ZONE,
    today: TODAY,
    now: NOW,
    currency: "USD",
    bookingDetailsAvailable: true,
    features: { hasQuotes: true, hasTasks: true, hasCalendar: true },
    ...extra,
  };
}

test("the work summary reads quotes, bills, visits and tasks for one contact", async () => {
  const result = await getContactWorkSummary(service, tenantA, personA, options());
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  const summary = result.data;

  assert.equal(summary.quotes.count, 2);
  assert.equal(summary.quotes.rows.length, 2);
  assert.deepEqual(
    summary.quotes.rows.map((row) => row.id),
    [quoteDraft.id, quoteSent.id],
    "quotes are newest first",
  );
  const sent = summary.quotes.rows.find((row) => row.id === quoteSent.id);
  assert.equal(sent.number, quoteSent.number);
  assert.equal(sent.title, "Brake work");
  assert.equal(sent.statusWords, "Sent");
  assert.equal(sent.tone, "neutral");
  assert.equal(sent.totalCents, 6000);
  assert.equal(sent.dateLabel, "Valid until Dec 31, 2026");
  assert.equal(sent.href, `/quotes/${quoteSent.id}`);
  const draft = summary.quotes.rows.find((row) => row.id === quoteDraft.id);
  assert.equal(draft.statusWords, "Draft");
  assert.equal(draft.totalCents, 10000);
  assert.equal(draft.dateLabel, "No end date");
  assert.equal(quoteTotalWords(sent.totalCents, "USD"), "$60.00");

  assert.equal(summary.invoices.count, 4);
  assert.equal(summary.invoices.totalBilledCents, 15000);
  assert.equal(summary.invoices.totalDueCents, 6000);
  assert.equal(summary.invoices.currency, "USD");
  assert.equal(summary.invoices.rows.length, 3, "only the last three invoices show");
  assert.deepEqual(
    summary.invoices.rows.map((row) => row.id),
    [invoiceVoid.id, invoiceDraft.id, invoicePaid.id],
  );
  assert.equal(summary.invoices.rows.some((row) => row.id === invoiceSent.id), false);
  const paid = summary.invoices.rows.find((row) => row.id === invoicePaid.id);
  assert.equal(paid.stateWords, "Paid");
  assert.equal(paid.tone, "ok");
  assert.equal(paid.totalCents, 5000);
  assert.equal(paid.owedCents, 0);
  assert.equal(paid.href, `/invoices/${invoicePaid.id}`);

  assert.equal(summary.visits.length, 3);
  assert.deepEqual(
    summary.visits.map((visit) => visit.id),
    [visitOne, visitTwo, visitThree],
  );
  const firstVisit = summary.visits[0];
  assert.equal(firstVisit.day, "Dec 20, 2026");
  assert.equal(firstVisit.time, "9:00 AM");
  assert.equal(firstVisit.serviceName, `Deep clean ${stamp}`);
  assert.equal(firstVisit.href, `/booking/details/${visitOne}`);

  assert.equal(summary.tasks.count, 4);
  assert.equal(summary.tasks.rows.length, 3);
  assert.deepEqual(
    summary.tasks.rows.map((task) => task.id),
    [taskOne, taskTwo, taskThree],
  );
  assert.equal(summary.tasks.rows[0].title, "Two days late");
  assert.equal(summary.tasks.rows[0].dueWords, "2 days late");
  assert.equal(summary.tasks.rows[1].dueWords, "Due today");
  assert.equal(summary.tasks.rows[2].dueWords, "Tomorrow");
  assert.equal(summary.tasks.rows[0].href, `/tasks/${taskOne}`);
});


test("a contact with nothing shows the four plain empty lines", async () => {
  const result = await getContactWorkSummary(service, tenantA, emptyPersonA, options());
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  const summary = result.data;
  assert.equal(summary.quotes.count, 0);
  assert.deepEqual(summary.quotes.rows, []);
  assert.equal(summary.invoices.count, 0);
  assert.equal(summary.invoices.totalBilledCents, 0);
  assert.equal(summary.invoices.totalDueCents, 0);
  assert.deepEqual(summary.invoices.rows, []);
  assert.deepEqual(summary.visits, []);
  assert.equal(summary.tasks.count, 0);
  assert.deepEqual(summary.tasks.rows, []);

  assert.equal(CONTACT_WORK_EMPTY.quotes, "No quotes yet for this contact.");
  assert.equal(CONTACT_WORK_EMPTY.invoices, "No invoices yet for this contact.");
  assert.equal(CONTACT_WORK_EMPTY.visits, "No visits coming up for this contact.");
  assert.equal(CONTACT_WORK_EMPTY.tasks, "No open tasks for this contact.");
  for (const sentence of Object.values(CONTACT_WORK_EMPTY)) {
    assert.ok(sentence.endsWith("."));
    assert.ok(!sentence.includes("—"));
  }
});

test("another business's records never appear in the contact work summary", async () => {
  const crossedIntoA = await getContactWorkSummary(service, tenantA, personB, options());
  assert.equal(crossedIntoA.ok, true);
  if (crossedIntoA.ok) {
    assert.equal(crossedIntoA.data.quotes.count, 0);
    assert.equal(crossedIntoA.data.invoices.count, 0);
    assert.equal(crossedIntoA.data.invoices.totalBilledCents, 0);
    assert.equal(crossedIntoA.data.visits.length, 0);
    assert.equal(crossedIntoA.data.tasks.count, 0);
  }

  const crossedIntoB = await getContactWorkSummary(service, tenantB, personA, options());
  assert.equal(crossedIntoB.ok, true);
  if (crossedIntoB.ok) {
    assert.equal(crossedIntoB.data.quotes.count, 0);
    assert.equal(crossedIntoB.data.invoices.count, 0);
    assert.equal(crossedIntoB.data.visits.length, 0);
    assert.equal(crossedIntoB.data.tasks.count, 0);
  }

  const ownB = await getContactWorkSummary(service, tenantB, personB, options());
  assert.equal(ownB.ok, true);
  if (ownB.ok) {
    assert.equal(ownB.data.quotes.count, 1);
    assert.equal(ownB.data.invoices.count, 1);
    assert.equal(ownB.data.invoices.totalBilledCents, 3000);
    assert.equal(ownB.data.invoices.totalDueCents, 3000);
    assert.equal(ownB.data.visits.length, 1);
    assert.equal(ownB.data.tasks.count, 1);
  }
});

test("feature flags hide the sections that are off", async () => {
  const result = await getContactWorkSummary(
    service,
    tenantA,
    personA,
    options({ features: { hasQuotes: false, hasTasks: false, hasCalendar: false } }),
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.quotes.count, 0);
  assert.equal(result.data.invoices.count, 0);
  assert.equal(result.data.visits.length, 0);
  assert.equal(result.data.tasks.count, 0);
});

test("the page places Work with this contact below the existing overview", () => {
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  const component = readFileSync("components/client/contacts/ContactWorkSummary.tsx", "utf8");
  const query = readFileSync("lib/db/contact-work.ts", "utf8");

  assert.match(page, /import \{ getContactWorkSummary \} from "@\/lib\/db\/contact-work"/);
  assert.match(page, /getContactWorkSummary\(supabase, tenantId, id, \{/);
  assert.ok(
    page.indexOf("</ContactPageBlocks>") < page.indexOf("<ContactWorkSummary"),
    "the new section renders after the existing overview blocks",
  );
  assert.match(component, /Work with this person/);
  assert.match(component, /View all/);
  assert.match(component, /min-h-11/);
  assert.match(component, /\/quotes\?contact=\$\{contactId\}/);
  assert.match(component, /\/invoices\?contact=\$\{contactId\}/);
  assert.match(component, /\/visits\?contact=\$\{contactId\}/);
  assert.match(component, /\/tasks\?person=\$\{contactId\}/);
  assert.match(component, /CONTACT_WORK_EMPTY\.quotes/);
  assert.match(component, /CONTACT_WORK_EMPTY\.invoices/);
  assert.match(component, /CONTACT_WORK_EMPTY\.visits/);
  assert.match(component, /CONTACT_WORK_EMPTY\.tasks/);
  assert.doesNotMatch(component, /shadow-/);
  assert.match(query, /\.eq\("tenant_id", tenantId\)/);
  assert.match(query, /\.eq\("contact_id", contactId\)/);
});
