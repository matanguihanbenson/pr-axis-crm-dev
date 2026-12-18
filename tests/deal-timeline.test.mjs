import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The deal timeline reads one deal's stage moves, note, quotes sent and
 * answered, invoices and payments linked through its contact or company,
 * visits for its contact, and only the emails that belong to this deal. It
 * keeps tenant filters, hides full message bodies, pages newest first and
 * returns the exact empty sentence.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP deal timeline gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const {
  DEAL_TIMELINE_EMPTY,
  getDealTimelinePage,
  stageAgeWords,
} = await import("@/lib/db/deal-timeline");
const { DEAL_EMPTY, DEAL_LINKED_EMPTY } = await import("@/lib/db/opportunities");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const now = new Date("2026-12-16T12:00:00.000Z");
const today = "2026-12-16";
const FULL_BODY = `SECRETBODY-${"x".repeat(180)}`;
const FEATURES = { hasMessages: true, hasCalendar: true, hasQuotes: true };

let tenantA;
let tenantB;
let companyA;
let contactFull;
let contactEmpty;
let contactMany;
let contactOther;
let serviceId;
let pipelineId;
let stageOne;
let stageTwo;
let stageTwoName;
let dealFull;
let dealEmpty;
let dealMany;
let dealOther;
let nextVisitId;
let quoteId;
let quoteNumber;
let invoiceId;
let invoiceNumber;

function token() {
  return randomUUID().replace(/-/g, "").repeat(2);
}

async function makeTenant(label) {
  const suffix = `${stamp}${label}`;
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Deal Timeline QA ${label} ${stamp}`,
      slug: `deal-timeline-qa-${suffix}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(suffix).slice(-7)}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function defaultPipeline(tenantId) {
  const existing = await service
    .from("pipelines")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("is_default", true)
    .maybeSingle();
  assert.equal(existing.error, null, String(existing.error));
  if (existing.data) return existing.data.id;
  const made = await service
    .from("pipelines")
    .insert({ tenant_id: tenantId, name: "Sales", is_default: true })
    .select("id")
    .single();
  assert.equal(made.error, null, String(made.error));
  return made.data.id;
}

async function makePerson(tenantId, name, extra = {}) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1555${String(stamp).slice(-4)}${Math.floor(Math.random() * 900)}`,
      source: "manual",
      lifecycle: "lead",
      last_activity_at: now.toISOString(),
      tags: [],
      ...extra,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function makeDeal(tenantId, contactId, pipeline, stageId, title, extra = {}) {
  const row = await service
    .from("opportunities")
    .insert({
      tenant_id: tenantId,
      pipeline_id: pipeline,
      stage_id: stageId,
      contact_id: contactId,
      title,
      next_action: "Review this deal",
      created_at: "2026-12-01T09:00:00.000Z",
      ...extra,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");

  pipelineId = await defaultPipeline(tenantA);
  const pipelineB = await defaultPipeline(tenantB);
  stageOne = await service
    .from("pipeline_stages")
    .insert({ tenant_id: tenantA, pipeline_id: pipelineId, name: `New ${stamp}`, position: 10 })
    .select("id, name")
    .single();
  assert.equal(stageOne.error, null, String(stageOne.error));
  stageTwo = await service
    .from("pipeline_stages")
    .insert({ tenant_id: tenantA, pipeline_id: pipelineId, name: `Won ${stamp}`, position: 11 })
    .select("id, name")
    .single();
  assert.equal(stageTwo.error, null, String(stageTwo.error));
  stageTwoName = stageTwo.data.name;

  const stageB = await service
    .from("pipeline_stages")
    .insert({ tenant_id: tenantB, pipeline_id: pipelineB, name: `Other ${stamp}`, position: 10 })
    .select("id")
    .single();
  assert.equal(stageB.error, null, String(stageB.error));

  const company = await service
    .from("companies")
    .insert({
      tenant_id: tenantA,
      name: `Maria Bakery Co ${stamp}`,
      logo_url: "https://example.com/maria-bakery-logo.png",
    })
    .select("id")
    .single();
  assert.equal(company.error, null, String(company.error));
  companyA = company.data.id;

  const svc = await service
    .from("services")
    .insert({ tenant_id: tenantA, name: "Website consult", price_cents: 5000, length_minutes: 60 })
    .select("id")
    .single();
  assert.equal(svc.error, null, String(svc.error));
  serviceId = svc.data.id;

  contactFull = await makePerson(tenantA, "Maria Santos", {
    email: `maria.${stamp}@example.com`,
    company_id: companyA,
  });
  contactEmpty = await makePerson(tenantA, "Empty Deal Person");
  contactMany = await makePerson(tenantA, "Many Deals Person");
  contactOther = await makePerson(tenantB, "Other Business Person");

  dealFull = await makeDeal(tenantA, contactFull, pipelineId, stageOne.data.id, "New website for Maria's bakery", {
    value_amount: 2500,
    value_currency_code: "USD",
    value_original_amount: 2500,
    value_original_currency: "USD",
    notes: "Customer wants launch before the market day.",
    updated_at: "2026-12-10T09:00:00.000Z",
  });
  const moved = await service
    .from("opportunities")
    .update({ stage_id: stageTwo.data.id })
    .eq("id", dealFull)
    .eq("tenant_id", tenantA);
  assert.equal(moved.error, null, String(moved.error));
  const event = await service
    .from("opportunity_stage_events")
    .update({ moved_at: "2026-12-15T12:00:00.000Z" })
    .eq("opportunity_id", dealFull)
    .eq("tenant_id", tenantA)
    .select("id")
    .single();
  assert.equal(event.error, null, String(event.error));
  await service
    .from("opportunities")
    .update({ updated_at: "2026-12-10T09:00:00.000Z" })
    .eq("id", dealFull)
    .eq("tenant_id", tenantA);

  dealEmpty = await makeDeal(tenantA, contactEmpty, pipelineId, stageOne.data.id, "Empty deal", {
    created_at: "2026-12-14T09:00:00.000Z",
    updated_at: "2026-12-14T09:00:00.000Z",
  });
  dealMany = await makeDeal(tenantA, contactMany, pipelineId, stageOne.data.id, "Bulk website deal", {
    created_at: "2026-11-01T09:00:00.000Z",
    updated_at: "2026-11-01T09:00:00.000Z",
  });
  dealOther = await makeDeal(tenantB, contactOther, pipelineB, stageB.data.id, "Other business deal");

  const visit = async (tenantId, contactId, title, startsAt, status) => {
    const start = new Date(startsAt);
    const row = await service
      .from("appointments")
      .insert({
        tenant_id: tenantId,
        contact_id: contactId,
        title,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 60 * 60_000).toISOString(),
        status,
        service_id: tenantId === tenantA ? serviceId : null,
        is_test: false,
      })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  };
  await visit(tenantA, contactFull, "Website consult", "2026-12-01T09:00:00Z", "completed");
  nextVisitId = await visit(tenantA, contactFull, "Website consult", "2026-12-18T09:00:00Z", "booked");
  await visit(tenantB, contactFull, "Other business visit", "2026-12-12T09:00:00Z", "completed");

  quoteNumber = `Q-${String(stamp).slice(-6)}`;
  const quote = await service
    .from("quotes")
    .insert({
      tenant_id: tenantA,
      contact_id: contactFull,
      service_id: serviceId,
      number: quoteNumber,
      title: "Bakery website build",
      status: "accepted",
      valid_until: "2026-12-20",
      sent_at: "2026-12-05T10:00:00Z",
      decided_at: "2026-12-06T10:00:00Z",
      created_at: "2026-12-04T09:00:00Z",
    })
    .select("id")
    .single();
  assert.equal(quote.error, null, String(quote.error));
  quoteId = quote.data.id;
  const quoteLine = await service.from("quote_lines").insert({
    quote_id: quoteId,
    description: "Website design and build",
    quantity: 1,
    unit_price_cents: 250000,
    position: 0,
  });
  assert.equal(quoteLine.error, null, String(quoteLine.error));

  invoiceNumber = `INV-${String(stamp).slice(-6)}`;
  const invoice = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenantA,
      contact_id: contactFull,
      company_id: null,
      quote_id: quoteId,
      number: invoiceNumber,
      issue_date: "2026-12-02",
      due_date: "2026-12-05",
      state: "sent",
      total_cents: 20000,
      sent_at: "2026-12-02T10:00:00Z",
      token: token(),
      currency: "USD",
    })
    .select("id")
    .single();
  assert.equal(invoice.error, null, String(invoice.error));
  invoiceId = invoice.data.id;
  const payment = await service
    .from("customer_invoice_payments")
    .insert({
      tenant_id: tenantA,
      invoice_id: invoiceId,
      amount_cents: 5000,
      paid_on: "2026-12-04",
      method: "cash",
    })
    .select("id")
    .single();
  assert.equal(payment.error, null, String(payment.error));
  await service
    .from("customer_invoice_payments")
    .update({ created_at: "2026-12-04T10:00:00Z" })
    .eq("id", payment.data.id);

  const companyInvoice = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenantA,
      contact_id: null,
      company_id: companyA,
      quote_id: null,
      number: `INV-CO-${String(stamp).slice(-6)}`,
      issue_date: "2026-12-08",
      due_date: "2026-12-10",
      state: "paid",
      total_cents: 5000,
      sent_at: "2026-12-08T10:00:00Z",
      paid_at: "2026-12-09T10:00:00Z",
      token: token(),
      currency: "USD",
    })
    .select("id")
    .single();
  assert.equal(companyInvoice.error, null, String(companyInvoice.error));

  const messages = await service.from("messages").insert([
    {
      tenant_id: tenantA,
      contact_id: contactFull,
      channel: "email",
      direction: "outbound",
      body: FULL_BODY,
      subject: `Quote ${quoteNumber} sent`,
      status: "sent",
      sent_at: "2026-12-05T11:00:00Z",
      created_at: "2026-12-05T11:00:00Z",
      is_test: false,
    },
    {
      tenant_id: tenantA,
      contact_id: contactFull,
      channel: "email",
      direction: "outbound",
      body: FULL_BODY,
      subject: "Monthly newsletter",
      status: "sent",
      sent_at: "2026-12-07T11:00:00Z",
      created_at: "2026-12-07T11:00:00Z",
      is_test: false,
    },
    {
      tenant_id: tenantB,
      contact_id: contactFull,
      channel: "email",
      direction: "outbound",
      body: FULL_BODY,
      subject: `Quote ${quoteNumber} other business`,
      status: "sent",
      sent_at: "2026-12-08T11:00:00Z",
      created_at: "2026-12-08T11:00:00Z",
      is_test: false,
    },
  ]);
  assert.equal(messages.error, null, String(messages.error));

  const held = await service.from("mail_messages").insert({
    tenant_id: tenantA,
    tenant_code: tenantA,
    address: `maria.${stamp}@example.com`,
    sender: "billing@example.com",
    subject: `Reminder for invoice ${invoiceNumber}`,
    body_text: FULL_BODY,
    thread_key: `thread-${stamp}`,
    provider_message_id: `provider-${stamp}`,
    mail_check: {},
    state: "held",
    held_reason: "provider_refused",
    received_at: "2026-12-09T10:00:00Z",
  });
  assert.equal(held.error, null, String(held.error));

  const bulk = [];
  for (let index = 0; index < 25; index += 1) {
    const at = new Date(Date.UTC(2026, 10, 1, 10, index)).toISOString();
    bulk.push({
      tenant_id: tenantA,
      contact_id: contactMany,
      channel: "email",
      direction: "outbound",
      body: "Bulk mail",
      subject: `Bulk website deal update ${index}`,
      status: "sent",
      sent_at: at,
      created_at: at,
      is_test: false,
    });
  }
  const bulkInsert = await service.from("messages").insert(bulk);
  assert.equal(bulkInsert.error, null, String(bulkInsert.error));
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("the deal timeline joins stage moves, notes, quotes, invoices, payments, visits and deal emails", async () => {
  const result = await getDealTimelinePage(service, tenantA, dealFull, {
    timeZone: "UTC",
    now,
    today,
    currency: "USD",
    features: FEATURES,
    bookingDetailsAvailable: true,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok || !result.data) return;
  const data = result.data;
  const kinds = new Set(data.entries.map((entry) => entry.kind));
  for (const kind of ["note", "pipeline", "quote", "invoice", "payment", "visit", "email"]) {
    assert.ok(kinds.has(kind), `the timeline includes ${kind}`);
  }

  assert.equal(data.contact?.id, contactFull);
  assert.equal(data.contact?.name, "Maria Santos");
  assert.equal(data.company?.id, companyA);
  assert.equal(data.company?.logoUrl, "https://example.com/maria-bakery-logo.png");

  const note = data.entries.find((entry) => entry.kind === "note");
  assert.ok(note?.title.includes("Customer wants launch"));
  assert.equal(note?.href, `/pipeline/${dealFull}`);

  const moved = data.entries.find((entry) => entry.kind === "pipeline");
  assert.ok(moved?.title.includes(stageTwoName));
  assert.ok(moved?.title.includes("New website for Maria's bakery"));
  assert.ok(moved?.detail?.includes("From"));

  const quoteSent = data.entries.find(
    (entry) => entry.kind === "quote" && entry.key === `quote-sent-${quoteId}`,
  );
  assert.ok(quoteSent);
  assert.ok(quoteSent.title.includes(quoteNumber));
  assert.equal(quoteSent.state, "Sent");
  assert.equal(quoteSent.href, `/quotes/${quoteId}`);
  const quoteAccepted = data.entries.find(
    (entry) => entry.kind === "quote" && entry.key === `quote-answer-${quoteId}`,
  );
  assert.ok(quoteAccepted);
  assert.equal(quoteAccepted.state, "Accepted");
  assert.equal(quoteAccepted.tone, "ok");

  const overdueInvoice = data.entries.find(
    (entry) => entry.kind === "invoice" && entry.state === "Overdue",
  );
  assert.ok(overdueInvoice);
  assert.equal(overdueInvoice.href, `/invoices/${invoiceId}`);
  assert.ok(overdueInvoice.detail?.includes("$150 owed"));
  const paidInvoice = data.entries.find(
    (entry) => entry.kind === "invoice" && entry.state === "Paid",
  );
  assert.ok(paidInvoice, "an invoice linked through the company is listed");

  const paymentEntry = data.entries.find((entry) => entry.kind === "payment");
  assert.ok(paymentEntry);
  assert.ok(paymentEntry.title.includes(invoiceNumber));
  assert.ok(paymentEntry.detail?.includes("$50"));
  assert.equal(paymentEntry.href, `/invoices/${invoiceId}`);

  const visit = data.entries.find((entry) => entry.kind === "visit" && entry.state === "Completed");
  assert.ok(visit);
  assert.ok(visit.title.includes("Website consult"));
  const next = data.entries.find(
    (entry) => entry.kind === "visit" && entry.href === `/booking/details/${nextVisitId}`,
  );
  assert.ok(next);
  assert.equal(next.state, "Booked");

  const quoteEmail = data.entries.find(
    (entry) => entry.kind === "email" && entry.title === `Email: Quote ${quoteNumber} sent`,
  );
  assert.equal(quoteEmail?.state, "Sent");
  assert.equal(quoteEmail?.href, `/messages?c=${contactFull}`);
  const heldEmail = data.entries.find(
    (entry) => entry.kind === "email" && entry.title === `Email: Reminder for invoice ${invoiceNumber}`,
  );
  assert.equal(heldEmail?.state, "Held");
  assert.equal(heldEmail?.href, "/held-mail");
  assert.equal(
    data.entries.some((entry) => entry.title === "Email: Monthly newsletter"),
    false,
    "an email that does not belong to this deal is hidden",
  );
  assert.equal(
    data.entries.some((entry) => entry.title.includes("other business")),
    false,
    "another business's email is hidden",
  );

  assert.deepEqual(
    data.entries.map((entry) => entry.at),
    [...data.entries.map((entry) => entry.at)].sort((left, right) => right.localeCompare(left)),
    "entries are newest first",
  );

  assert.equal(data.stageHistory.length, 1);
  assert.equal(data.stageHistory[0].from, stageOne.data.name);
  assert.equal(data.stageHistory[0].to, stageTwoName);
  assert.equal(Date.parse(data.stageHistory[0].at), Date.parse("2026-12-15T12:00:00.000Z"));

  assert.equal(data.quotes.length, 1);
  assert.equal(data.quotes[0].id, quoteId);
  assert.equal(data.quotes[0].number, quoteNumber);
  assert.equal(data.quotes[0].href, `/quotes/${quoteId}`);
  assert.equal(data.quotes[0].statusWords, "Accepted");
  assert.equal(data.quotes[0].totalCents, 250000);
  assert.equal(data.quotes[0].currency, "USD");

  const contactInvoice = data.invoices.find((invoice) => invoice.id === invoiceId);
  assert.ok(contactInvoice);
  assert.equal(contactInvoice.href, `/invoices/${invoiceId}`);
  assert.equal(contactInvoice.stateWord, "Overdue");
  assert.equal(contactInvoice.totalCents, 20000);
  assert.equal(contactInvoice.owedCents, 15000);
  assert.equal(contactInvoice.overdue, true);
  assert.ok(data.invoices.some((invoice) => invoice.stateWord === "Paid"), "a company invoice is listed");
});

test("the action strip shows amount, stage age, next visit, open invoices and overdue amount", async () => {
  const result = await getDealTimelinePage(service, tenantA, dealFull, {
    timeZone: "UTC",
    now,
    today,
    currency: "USD",
    features: FEATURES,
    bookingDetailsAvailable: true,
  });
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  const { actions } = result.data;
  assert.ok(actions.amount.value.includes("2,500"), JSON.stringify(actions.amount));
  assert.equal(actions.amount.detail, null);
  assert.equal(actions.stage.value, stageTwoName);
  assert.equal(actions.stage.detail, "In this stage for 1 day");
  assert.equal(actions.nextVisit?.id, nextVisitId);
  assert.equal(actions.nextVisit?.service, "Website consult");
  assert.equal(actions.nextVisit?.statusWords, "Booked");
  assert.equal(actions.nextVisit?.until, "In 2 days, 9:00 AM");
  assert.equal(actions.nextVisit?.href, `/booking/details/${nextVisitId}`);
  assert.equal(actions.openInvoiceCount, 1);
  assert.deepEqual(actions.openOwed, [{ currency: "USD", cents: 15000 }]);
  assert.equal(actions.overdueCount, 1);
  assert.deepEqual(actions.overdueOwed, [{ currency: "USD", cents: 15000 }]);
});

test("a deal with no history returns the exact empty sentence and zero action cells", async () => {
  const result = await getDealTimelinePage(service, tenantA, dealEmpty, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok || !result.data) return;
  assert.deepEqual(result.data.entries, []);
  assert.equal(DEAL_TIMELINE_EMPTY, "Nothing has happened with this deal yet.");
  assert.equal(result.data.company, null);
  assert.equal(result.data.actions.amount.value, "No value");
  assert.equal(result.data.actions.amount.detail, DEAL_EMPTY.value);
  assert.equal(result.data.actions.nextVisit, null);
  assert.equal(result.data.actions.openInvoiceCount, 0);
  assert.equal(result.data.actions.overdueCount, 0);
  assert.equal(result.data.hasMore, false);
  assert.deepEqual(result.data.stageHistory, []);
  assert.deepEqual(result.data.quotes, []);
  assert.deepEqual(result.data.invoices, []);
  assert.equal(result.data.showQuotes, true);
  assert.equal(DEAL_LINKED_EMPTY.contact, "No contact linked.");
  assert.equal(DEAL_LINKED_EMPTY.company, "No company linked.");
  assert.equal(DEAL_LINKED_EMPTY.quotes, "No quotes linked yet.");
  assert.equal(DEAL_LINKED_EMPTY.invoices, "No invoices linked yet.");
  assert.equal(DEAL_LINKED_EMPTY.stageHistory, "No stage changes yet.");
});

test("paging shows the first 20 newest entries then older ones", async () => {
  const first = await getDealTimelinePage(service, tenantA, dealMany, {
    timeZone: "UTC",
    now,
    today,
    features: { hasMessages: true },
    limit: 20,
    page: 1,
  });
  assert.equal(first.ok, true);
  if (!first.ok || !first.data) return;
  assert.equal(first.data.entries.length, 20);
  assert.equal(first.data.hasMore, true);
  assert.equal(first.data.entries[0].title, "Email: Bulk website deal update 24");

  const more = await getDealTimelinePage(service, tenantA, dealMany, {
    timeZone: "UTC",
    now,
    today,
    features: { hasMessages: true },
    limit: 40,
    page: 2,
  });
  assert.equal(more.ok, true);
  if (!more.ok || !more.data) return;
  assert.equal(more.data.entries.length, 25);
  assert.equal(more.data.hasMore, false);
  assert.equal(more.data.entries.at(-1)?.title, "Email: Bulk website deal update 0");
  assert.equal(new Set(more.data.entries.map((entry) => entry.key)).size, 25);
});

test("every read stays inside the business and full message bodies do not leave the reader", async () => {
  const mine = await getDealTimelinePage(service, tenantA, dealFull, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(mine.ok, true);
  if (!mine.ok || !mine.data) return;
  assert.equal(JSON.stringify(mine.data).includes(FULL_BODY), false);
  assert.equal(JSON.stringify(mine.data).includes("SECRETBODY"), false);
  assert.equal(
    mine.data.entries.some((entry) => entry.title.includes("Other business")),
    false,
  );

  const crossed = await getDealTimelinePage(service, tenantA, dealOther, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(crossed.ok, true);
  if (crossed.ok) assert.equal(crossed.data, null);

  const reversed = await getDealTimelinePage(service, tenantB, dealFull, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(reversed.ok, true);
  if (reversed.ok) assert.equal(reversed.data, null);
});

test("a disabled feature hides its entries and strip cell, while notes and stage moves remain", async () => {
  const result = await getDealTimelinePage(service, tenantA, dealFull, {
    timeZone: "UTC",
    now,
    today,
    features: { hasMessages: false, hasCalendar: false, hasQuotes: false },
  });
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  assert.deepEqual(
    result.data.entries.map((entry) => entry.kind).sort(),
    ["note", "pipeline"],
  );
  assert.equal(result.data.showVisits, false);
  assert.equal(result.data.showQuotes, false);
  assert.equal(result.data.showInvoices, false);
  assert.deepEqual(result.data.quotes, []);
  assert.deepEqual(result.data.invoices, []);
  assert.equal(result.data.stageHistory.length, 1);
  assert.equal(result.data.actions.nextVisit, null);
  assert.equal(result.data.actions.openInvoiceCount, 0);
});

test("the deal page and contact page share one timeline panel and keep the linked-record fallbacks", () => {
  const contactSource = readFileSync("components/client/ContactTimeline.tsx", "utf8");
  const dealSource = readFileSync("components/client/DealTimeline.tsx", "utf8");
  const sharedSource = readFileSync("components/shared/TimelinePanel.tsx", "utf8");
  const pageSource = readFileSync("app/(client)/pipeline/[id]/page.tsx", "utf8");
  const headerSource = readFileSync("components/client/pipeline/DealHeaderCard.tsx", "utf8");
  const sectionsSource = readFileSync("components/client/pipeline/DealDetailSections.tsx", "utf8");
  assert.match(contactSource, /from "@\/components\/shared\/TimelinePanel"/);
  assert.match(dealSource, /from "@\/components\/shared\/TimelinePanel"/);
  assert.match(sharedSource, /Show more/);
  assert.match(sharedSource, /\?tl=\$\{page \+ 1\}#timeline/);
  assert.match(pageSource, /DealTimelinePanel/);
  assert.match(pageSource, /DealHeaderCard/);
  assert.match(pageSource, /DealDetailSections/);
  assert.match(headerSource, /<h1/);
  assert.match(headerSource, /DEAL_LINKED_EMPTY\.contact/);
  assert.match(headerSource, /DEAL_LINKED_EMPTY\.company/);
  assert.match(sectionsSource, /title="Stage history"/);
  assert.match(sectionsSource, /DEAL_LINKED_EMPTY\.stageHistory/);
  assert.match(sectionsSource, /title="Quotes"/);
  assert.match(sectionsSource, /DEAL_LINKED_EMPTY\.quotes/);
  assert.match(sectionsSource, /title="Invoices"/);
  assert.match(sectionsSource, /DEAL_LINKED_EMPTY\.invoices/);
  assert.equal(stageAgeWords("2026-12-16T11:30:00.000Z", now), "In this stage for 30 min");
});
