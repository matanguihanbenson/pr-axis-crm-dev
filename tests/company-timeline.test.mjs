import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

/**
 * The company timeline reads one company's notes, deal stage moves, quotes sent
 * and answered, invoices and payments linked to the company or its contacts,
 * visits for its contacts, and emails for its contacts or the company. It keeps
 * tenant filters, pages newest first, uses the exact empty lines, and builds
 * the top strip totals from open deals and open or overdue invoices.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP company timeline gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const {
  COMPANY_LINKED_EMPTY,
  COMPANY_TIMELINE_EMPTY,
  getCompanyTimelinePage,
  pickMainContact,
} = await import("@/lib/db/company-timeline");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const now = new Date("2026-12-16T12:00:00.000Z");
const today = "2026-12-16";
const FULL_BODY = `SECRETBODY-${"x".repeat(180)}`;
const FEATURES = { hasMessages: true, hasPipeline: true, hasCalendar: true, hasQuotes: true };

let tenantA;
let tenantB;
let companyFull;
let companyEmpty;
let companyMany;
let companyOther;
let contactMaria;
let contactBen;
let contactMany;
let contactOutside;
let contactOther;
let pipelineId;
let stageOne;
let stageTwo;
let stageTwoName;
let dealFull;
let scheduledVisitId;
let nextVisitId;
let quoteId;
let quoteNumber;
let overdueInvoiceId;
let companyInvoiceId;

function token() {
  return randomUUID().replace(/-/g, "").repeat(2);
}

async function makeTenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Company Timeline QA ${label} ${stamp}`,
      slug: `company-timeline-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone: "UTC",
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

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");

  const existingPipeline = await service
    .from("pipelines")
    .select("id")
    .eq("tenant_id", tenantA)
    .eq("is_default", true)
    .maybeSingle();
  assert.equal(existingPipeline.error, null, String(existingPipeline.error));
  if (existingPipeline.data) {
    pipelineId = existingPipeline.data.id;
  } else {
    const pipeline = await service
      .from("pipelines")
      .insert({ tenant_id: tenantA, name: "Sales", is_default: true })
      .select("id")
      .single();
    assert.equal(pipeline.error, null, String(pipeline.error));
    pipelineId = pipeline.data.id;
  }
  const one = await service
    .from("pipeline_stages")
    .insert({ tenant_id: tenantA, pipeline_id: pipelineId, name: `New ${stamp}`, position: 10 })
    .select("id")
    .single();
  assert.equal(one.error, null, String(one.error));
  stageOne = one.data.id;
  const two = await service
    .from("pipeline_stages")
    .insert({ tenant_id: tenantA, pipeline_id: pipelineId, name: `Won ${stamp}`, position: 11 })
    .select("id, name")
    .single();
  assert.equal(two.error, null, String(two.error));
  stageTwo = two.data.id;
  stageTwoName = two.data.name;

  companyFull = await makeCompany(tenantA, `Full Company ${stamp}`, {
    email: `info.${stamp}@example.com`,
    phone: "+15550001111",
    website: "https://full.example.com",
    notes: "Prefers morning calls.",
    logo_url: "https://example.com/full-company-logo.png",
  });
  companyEmpty = await makeCompany(tenantA, `Empty Company ${stamp}`);
  companyMany = await makeCompany(tenantA, `Many Company ${stamp}`);
  companyOther = await makeCompany(tenantB, `Other Company ${stamp}`);

  contactMaria = await makePerson(tenantA, "Maria Santos", {
    company_id: companyFull,
    email: `maria.${stamp}@example.com`,
    lifecycle: "won",
    won_at: "2026-12-15T10:00:00.000Z",
    last_activity_at: "2026-12-15T10:00:00.000Z",
    notes: "Asked for the morning slot.",
  });
  contactBen = await makePerson(tenantA, "Ben Cruz", {
    company_id: companyFull,
    lifecycle: "lead",
    last_activity_at: "2026-12-10T10:00:00.000Z",
  });
  contactMany = await makePerson(tenantA, "Many Emails Person", {
    company_id: companyMany,
    email: `many.${stamp}@example.com`,
  });
  contactOutside = await makePerson(tenantA, "Outside Person");
  contactOther = await makePerson(tenantB, "Other Business Person", { company_id: companyOther });

  const deal = await service
    .from("opportunities")
    .insert({
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      stage_id: stageOne,
      contact_id: contactMaria,
      title: "Website rebuild",
      next_action: "Review the launch plan",
      value_amount: 1000,
      value_currency_code: "USD",
      expected_close_date: "2027-01-15",
      notes: "Customer wants the launch before the market day.",
      created_at: "2026-12-01T09:00:00.000Z",
      updated_at: "2026-12-01T09:00:00.000Z",
    })
    .select("id")
    .single();
  assert.equal(deal.error, null, String(deal.error));
  dealFull = deal.data.id;
  const moved = await service
    .from("opportunities")
    .update({ stage_id: stageTwo })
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

  const otherOpen = await service.from("opportunities").insert([
    {
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      stage_id: stageOne,
      contact_id: contactBen,
      title: "Follow-up job",
      next_action: "Send the estimate",
      value_amount: 250,
      value_currency_code: "USD",
      created_at: "2026-12-02T09:00:00.000Z",
      updated_at: "2026-12-02T09:00:00.000Z",
    },
    {
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      stage_id: stageOne,
      contact_id: contactBen,
      title: "Closed job",
      next_action: "None",
      value_amount: 9999,
      value_currency_code: "USD",
      closed_at: "2026-12-03T09:00:00.000Z",
      created_at: "2026-12-02T09:00:00.000Z",
      updated_at: "2026-12-03T09:00:00.000Z",
    },
  ]);
  assert.equal(otherOpen.error, null, String(otherOpen.error));

  const wonDeal = await service
    .from("opportunities")
    .insert({
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      stage_id: stageOne,
      contact_id: contactMaria,
      title: "Won job",
      next_action: "None",
      value_amount: 750,
      value_currency_code: "USD",
      created_at: "2026-12-02T09:00:00.000Z",
      updated_at: "2026-12-09T09:00:00.000Z",
    })
    .select("id")
    .single();
  assert.equal(wonDeal.error, null, String(wonDeal.error));
  const archivedWon = await service
    .from("opportunities")
    .delete()
    .eq("id", wonDeal.data.id)
    .eq("tenant_id", tenantA);
  assert.equal(archivedWon.error, null, String(archivedWon.error));

  const visit = async (contactId, title, startsAt, status) => {
    const start = new Date(startsAt);
    const row = await service
      .from("appointments")
      .insert({
        tenant_id: tenantA,
        contact_id: contactId,
        title,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 60 * 60_000).toISOString(),
        status,
        is_test: false,
      })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  };
  scheduledVisitId = await visit(contactMaria, "Site visit", "2026-12-10T09:00:00Z", "completed");
  nextVisitId = await visit(contactMaria, "Site visit", "2026-12-18T09:00:00Z", "booked");
  await visit(contactOutside, "Outside visit", "2026-12-19T09:00:00Z", "booked");

  quoteNumber = `Q-${String(stamp).slice(-6)}`;
  const quote = await service
    .from("quotes")
    .insert({
      tenant_id: tenantA,
      contact_id: contactMaria,
      number: quoteNumber,
      title: "Website rebuild proposal",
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

  const invoice = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenantA,
      contact_id: contactMaria,
      company_id: null,
      quote_id: quoteId,
      number: `INV-${String(stamp).slice(-6)}`,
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
  overdueInvoiceId = invoice.data.id;
  const payment = await service
    .from("customer_invoice_payments")
    .insert({
      tenant_id: tenantA,
      invoice_id: overdueInvoiceId,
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
      company_id: companyFull,
      quote_id: null,
      number: `INV-CO-${String(stamp).slice(-6)}`,
      issue_date: "2026-12-08",
      due_date: "2026-12-20",
      state: "sent",
      total_cents: 5000,
      sent_at: "2026-12-08T10:00:00Z",
      token: token(),
      currency: "USD",
    })
    .select("id")
    .single();
  assert.equal(companyInvoice.error, null, String(companyInvoice.error));
  companyInvoiceId = companyInvoice.data.id;

  const messages = await service.from("messages").insert([
    {
      tenant_id: tenantA,
      contact_id: contactMaria,
      channel: "email",
      direction: "outbound",
      body: FULL_BODY,
      subject: "Welcome Maria",
      status: "sent",
      sent_at: "2026-12-07T11:00:00Z",
      created_at: "2026-12-07T11:00:00Z",
      is_test: false,
    },
    {
      tenant_id: tenantA,
      contact_id: contactOutside,
      channel: "email",
      direction: "outbound",
      body: FULL_BODY,
      subject: "Outside email",
      status: "sent",
      sent_at: "2026-12-07T12:00:00Z",
      created_at: "2026-12-07T12:00:00Z",
      is_test: false,
    },
    {
      tenant_id: tenantB,
      contact_id: contactMaria,
      channel: "email",
      direction: "outbound",
      body: FULL_BODY,
      subject: "Other business email",
      status: "sent",
      sent_at: "2026-12-08T11:00:00Z",
      created_at: "2026-12-08T11:00:00Z",
      is_test: false,
    },
  ]);
  assert.equal(messages.error, null, String(messages.error));

  const held = await service.from("mail_messages").insert([
    {
      tenant_id: tenantA,
      tenant_code: tenantA,
      address: `maria.${stamp}@example.com`,
      sender: "billing@example.com",
      subject: "Held for Maria",
      body_text: FULL_BODY,
      thread_key: `thread-maria-${stamp}`,
      provider_message_id: `provider-maria-${stamp}`,
      mail_check: {},
      state: "held",
      held_reason: "provider_refused",
      received_at: "2026-12-09T10:00:00Z",
    },
    {
      tenant_id: tenantA,
      tenant_code: tenantA,
      address: `info.${stamp}@example.com`,
      sender: "billing@example.com",
      subject: "Held for company",
      body_text: FULL_BODY,
      thread_key: `thread-company-${stamp}`,
      provider_message_id: `provider-company-${stamp}`,
      mail_check: {},
      state: "held",
      held_reason: "provider_refused",
      received_at: "2026-12-08T10:00:00Z",
    },
  ]);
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
      subject: `Bulk ${index}`,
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
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
});

test("the company timeline joins notes, deal moves, quotes, invoices, payments, visits and emails", async () => {
  const result = await getCompanyTimelinePage(service, tenantA, companyFull, {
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

  const companyNote = data.entries.find(
    (entry) => entry.kind === "note" && entry.href === `/companies/${companyFull}`,
  );
  assert.ok(companyNote?.title.includes("Prefers morning calls."));
  const contactNote = data.entries.find(
    (entry) => entry.kind === "note" && entry.href === `/contacts/${contactMaria}`,
  );
  assert.ok(contactNote?.title.includes("Asked for the morning slot."));
  const dealNote = data.entries.find(
    (entry) => entry.kind === "note" && entry.href === `/pipeline/${dealFull}`,
  );
  assert.ok(dealNote?.title.includes("Customer wants the launch"));

  const moved = data.entries.find((entry) => entry.kind === "pipeline");
  assert.ok(moved?.title.includes(stageTwoName));
  assert.ok(moved?.title.includes("Website rebuild"));
  assert.ok(moved?.detail?.includes("From"));
  assert.equal(moved?.href, `/pipeline/${dealFull}`);

  const quoteSent = data.entries.find(
    (entry) => entry.kind === "quote" && entry.key === `quote-sent-${quoteId}`,
  );
  assert.ok(quoteSent?.title.includes(quoteNumber));
  assert.equal(quoteSent?.state, "Sent");
  assert.equal(quoteSent?.href, `/quotes/${quoteId}`);
  const quoteAccepted = data.entries.find(
    (entry) => entry.kind === "quote" && entry.key === `quote-answer-${quoteId}`,
  );
  assert.equal(quoteAccepted?.state, "Accepted");
  assert.equal(quoteAccepted?.tone, "ok");

  const overdueInvoice = data.entries.find(
    (entry) => entry.kind === "invoice" && entry.state === "Overdue",
  );
  assert.ok(overdueInvoice);
  assert.equal(overdueInvoice.href, `/invoices/${overdueInvoiceId}`);
  assert.ok(overdueInvoice.detail?.includes("$150 owed"));
  const companyInvoice = data.entries.find(
    (entry) => entry.kind === "invoice" && entry.href === `/invoices/${companyInvoiceId}`,
  );
  assert.ok(companyInvoice, "an invoice linked through the company is listed");
  assert.equal(companyInvoice.state, "Sent");

  const paymentEntry = data.entries.find((entry) => entry.kind === "payment");
  assert.ok(paymentEntry?.detail?.includes("$50"));
  assert.equal(paymentEntry?.href, `/invoices/${overdueInvoiceId}`);

  const completedVisit = data.entries.find(
    (entry) => entry.kind === "visit" && entry.href === `/booking/details/${scheduledVisitId}`,
  );
  assert.equal(completedVisit?.state, "Completed");
  const nextVisit = data.entries.find(
    (entry) => entry.kind === "visit" && entry.href === `/booking/details/${nextVisitId}`,
  );
  assert.equal(nextVisit?.state, "Booked");
  assert.equal(JSON.stringify(data).includes("Outside visit"), false);

  const sentEmail = data.entries.find(
    (entry) => entry.kind === "email" && entry.title === "Email: Welcome Maria",
  );
  assert.equal(sentEmail?.state, "Sent");
  assert.equal(sentEmail?.href, `/messages?c=${contactMaria}`);
  const heldContact = data.entries.find(
    (entry) => entry.kind === "email" && entry.title === "Email: Held for Maria",
  );
  assert.equal(heldContact?.state, "Held");
  assert.equal(heldContact?.href, "/held-mail");
  const heldCompany = data.entries.find(
    (entry) => entry.kind === "email" && entry.title === "Email: Held for company",
  );
  assert.equal(heldCompany?.state, "Held");
  assert.equal(
    data.entries.some((entry) => entry.title.includes("Other business")),
    false,
  );
  assert.equal(JSON.stringify(data).includes(FULL_BODY), false);
  assert.equal(JSON.stringify(data).includes("SECRETBODY"), false);

  assert.deepEqual(
    data.entries.map((entry) => entry.at),
    [...data.entries.map((entry) => entry.at)].sort((left, right) => right.localeCompare(left)),
    "entries are newest first",
  );
});

test("the strip shows the main contact, open deals, logo and open and overdue invoice totals", async () => {
  const result = await getCompanyTimelinePage(service, tenantA, companyFull, {
    timeZone: "UTC",
    now,
    today,
    currency: "USD",
    features: FEATURES,
    bookingDetailsAvailable: true,
  });
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  const { actions, company, contacts, deals, invoices } = result.data;
  assert.equal(company.logoUrl, "https://example.com/full-company-logo.png");
  assert.equal(actions.mainContact?.id, contactMaria);
  assert.equal(actions.mainContact?.name, "Maria Santos");
  assert.equal(actions.mainContact?.href, `/contacts/${contactMaria}`);
  assert.equal(actions.openDealCount, 2);
  assert.deepEqual(actions.openDealTotals, [{ currency: "USD", cents: 125000 }]);
  assert.equal(actions.wonDealCount, 1);
  assert.deepEqual(actions.wonDealTotals, [{ currency: "USD", cents: 75000 }]);
  assert.equal(actions.openInvoiceCount, 2);
  assert.deepEqual(actions.openOwed, [{ currency: "USD", cents: 20000 }]);
  assert.equal(actions.overdueCount, 1);
  assert.deepEqual(actions.overdueOwed, [{ currency: "USD", cents: 15000 }]);
  assert.equal(actions.invoicesHref, `/invoices?company=${companyFull}`);
  assert.equal(actions.dealsHref, "/pipeline");

  assert.equal(contacts.length, 2);
  assert.equal(
    new Date(contacts.find((person) => person.id === contactMaria)?.nextVisitAt ?? 0).toISOString(),
    "2026-12-18T09:00:00.000Z",
  );
  assert.equal(deals.find((deal) => deal.id === dealFull)?.href, `/pipeline/${dealFull}`);
  assert.equal(deals.find((deal) => deal.title === "Closed job")?.open, false);
  assert.equal(deals.some((deal) => deal.title === "Won job"), false);
  assert.equal(result.data.showQuotes, true);
  const quoteRow = result.data.quotes.find((quote) => quote.id === quoteId);
  assert.ok(quoteRow, "the company quote is listed");
  assert.equal(quoteRow.href, `/quotes/${quoteId}`);
  assert.equal(quoteRow.statusWords, "Accepted");
  assert.equal(quoteRow.totalCents, 250000);
  assert.equal(quoteRow.currency, "USD");
  assert.equal(invoices.length, 2);
  assert.equal(
    invoices.find((invoice) => invoice.id === overdueInvoiceId)?.stateWord,
    "Overdue",
  );
  assert.equal(invoices.find((invoice) => invoice.id === overdueInvoiceId)?.owedCents, 15000);
  assert.equal(invoices.find((invoice) => invoice.id === companyInvoiceId)?.stateWord, "Sent");
  assert.equal(
    pickMainContact([
      { name: "Older", lastActivityAt: "2026-12-01T00:00:00Z" },
      { name: "Newer", lastActivityAt: "2026-12-15T00:00:00Z" },
    ])?.name,
    "Newer",
  );
});

test("an empty company returns the exact empty sentence and empty lists", async () => {
  const result = await getCompanyTimelinePage(service, tenantA, companyEmpty, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok || !result.data) return;
  assert.deepEqual(result.data.entries, []);
  assert.equal(COMPANY_TIMELINE_EMPTY, "Nothing has happened with this company yet.");
  assert.equal(COMPANY_LINKED_EMPTY.contacts, "No contacts linked yet.");
  assert.equal(COMPANY_LINKED_EMPTY.deals, "No deals linked yet.");
  assert.equal(COMPANY_LINKED_EMPTY.quotes, "No quotes linked yet.");
  assert.equal(COMPANY_LINKED_EMPTY.invoices, "No invoices linked yet.");
  assert.equal(result.data.hasMore, false);
  assert.equal(result.data.actions.mainContact, null);
  assert.equal(result.data.actions.openDealCount, 0);
  assert.equal(result.data.actions.wonDealCount, 0);
  assert.deepEqual(result.data.actions.wonDealTotals, []);
  assert.deepEqual(result.data.quotes, []);
  assert.equal(result.data.showQuotes, true);
  assert.equal(result.data.actions.openInvoiceCount, 0);
  assert.equal(result.data.actions.overdueCount, 0);
  assert.deepEqual(result.data.contacts, []);
  assert.deepEqual(result.data.deals, []);
  assert.deepEqual(result.data.invoices, []);
});

test("paging shows the first 20 newest entries then older ones", async () => {
  const first = await getCompanyTimelinePage(service, tenantA, companyMany, {
    timeZone: "UTC",
    now,
    today,
    features: { hasMessages: true },
    limit: 20,
    page: 1,
  });
  assert.equal(first.ok, true, JSON.stringify(first));
  if (!first.ok || !first.data) return;
  assert.equal(first.data.entries.length, 20);
  assert.equal(first.data.hasMore, true);
  assert.equal(first.data.entries[0].title, "Email: Bulk 24");

  const more = await getCompanyTimelinePage(service, tenantA, companyMany, {
    timeZone: "UTC",
    now,
    today,
    features: { hasMessages: true },
    limit: 40,
    page: 2,
  });
  assert.equal(more.ok, true, JSON.stringify(more));
  if (!more.ok || !more.data) return;
  assert.equal(more.data.entries.length, 25);
  assert.equal(more.data.hasMore, false);
  assert.equal(more.data.entries.at(-1)?.title, "Email: Bulk 0");
  assert.equal(new Set(more.data.entries.map((entry) => entry.key)).size, 25);
});

test("every read stays inside the business and a disabled feature hides its entries", async () => {
  const crossed = await getCompanyTimelinePage(service, tenantA, companyOther, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(crossed.ok, true);
  assert.equal(crossed.data, null);

  const reversed = await getCompanyTimelinePage(service, tenantB, companyFull, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(reversed.ok, true);
  assert.equal(reversed.data, null);

  const disabled = await getCompanyTimelinePage(service, tenantA, companyFull, {
    timeZone: "UTC",
    now,
    today,
    features: { hasMessages: false, hasPipeline: false, hasCalendar: false, hasQuotes: false },
  });
  assert.equal(disabled.ok, true, JSON.stringify(disabled));
  if (!disabled.ok || !disabled.data) return;
  assert.equal(disabled.data.showDeals, false);
  assert.equal(disabled.data.showQuotes, false);
  assert.equal(disabled.data.showInvoices, false);
  assert.equal(disabled.data.entries.some((entry) => entry.kind === "pipeline"), false);
  assert.equal(disabled.data.entries.some((entry) => entry.kind === "quote"), false);
  assert.equal(disabled.data.entries.some((entry) => entry.kind === "invoice"), false);
  assert.equal(disabled.data.entries.some((entry) => entry.kind === "visit"), false);
  assert.equal(disabled.data.entries.some((entry) => entry.kind === "email"), false);
  assert.equal(disabled.data.actions.openInvoiceCount, 0);
  assert.equal(disabled.data.actions.dealsHref, null);
  assert.equal(disabled.data.actions.invoicesHref, null);
});

test("the company page uses the shared timeline panel and removes the old duplicate blocks", () => {
  const timelineSource = readFileSync("components/client/CompanyTimeline.tsx", "utf8");
  const headerSource = readFileSync("components/client/company/CompanyHeaderCard.tsx", "utf8");
  const logoSource = readFileSync("components/client/CompanyLogoControl.tsx", "utf8");
  const blocksSource = readFileSync("components/client/company/CompanyContentBlocks.tsx", "utf8");
  const pageSource = readFileSync("app/(client)/companies/[id]/page.tsx", "utf8");
  assert.match(timelineSource, /from "@\/components\/shared\/TimelinePanel"/);
  assert.match(headerSource, /CompanyLogoControl/);
  assert.match(headerSource, /customerSinceWords/);
  assert.match(headerSource, /<h1/);
  assert.match(headerSource, /tel:/);
  assert.match(logoSource, /from "@\/components\/shared\/useOptimisticSave"/);
  assert.match(logoSource, /loading: "Saving the logo\.\.\."/);
  assert.match(logoSource, /createObjectURL/);
  assert.match(logoSource, /toastFailed\("save the logo"/);
  assert.match(pageSource, /CompanyHeaderCard/);
  assert.match(pageSource, /CompanyTimelinePanel/);
  assert.match(pageSource, /CompanyTimelinePage/);
  assert.match(blocksSource, /title="Quotes"/);
  assert.match(blocksSource, /COMPANY_LINKED_EMPTY\.quotes/);
  assert.match(blocksSource, /wonDealTotals|wonValue/);
  assert.doesNotMatch(blocksSource, /Who is here\?/);
  assert.doesNotMatch(blocksSource, /What is in play\?/);
  assert.doesNotMatch(blocksSource, /What happened lately\?/);
  assert.match(blocksSource, /COMPANY_LINKED_EMPTY\.contacts/);
  assert.match(blocksSource, /COMPANY_LINKED_EMPTY\.deals/);
  assert.match(blocksSource, /COMPANY_LINKED_EMPTY\.invoices/);
});
