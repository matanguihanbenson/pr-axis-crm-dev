import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The contact timeline reads one person's notes, past visits and next visit,
 * invoices, emails, deals and stage moves; it keeps tenant filters, hides full
 * message bodies, pages newest first and returns the exact empty sentence.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP contact timeline gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const {
  CONTACT_LINKED_EMPTY,
  CONTACT_TIMELINE_EMPTY,
  getContactTimelinePage,
} = await import("@/lib/db/contact-timeline");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const now = new Date("2026-12-16T12:00:00.000Z");
const today = "2026-12-16";
const FULL_BODY = `SECRETBODY-${"x".repeat(180)}`;
const FEATURES = { hasMessages: true, hasPipeline: true, hasCalendar: true, hasQuotes: true };

let tenantA;
let tenantB;
let fullContact;
let emptyContact;
let manyContact;
let otherContact;
let serviceId;
let stageOneName;
let stageTwoName;
let nextVisitId;
let sentInvoiceToken;
let overdueInvoiceToken;
let quoteId;
let quoteNumber;

function token() {
  return randomUUID().replace(/-/g, "").repeat(2);
}

async function makeTenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Timeline QA ${label} ${stamp}`,
      slug: `timeline-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "3" : "4"}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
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
      lifecycle: "won",
      won_at: now.toISOString(),
      last_activity_at: now.toISOString(),
      tags: [],
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
      ...extra,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function makeVisit(tenantId, contactId, title, startsAt, status, visitServiceId = serviceId) {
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
      service_id: visitServiceId,
      is_test: false,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function makeInvoice(input) {
  const row = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenantA,
      contact_id: fullContact,
      company_id: null,
      quote_id: null,
      note: null,
      currency: "USD",
      ...input,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

beforeAll(async () => {
  for (const file of [
    "20261218040000_email_replies.sql",
    "20261218100000_email_replies_owner_only.sql",
  ]) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 800));

  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");

  const pipelineExisting = await service
    .from("pipelines")
    .select("id")
    .eq("tenant_id", tenantA)
    .limit(1)
    .maybeSingle();
  assert.equal(pipelineExisting.error, null, String(pipelineExisting.error));
  const pipelineId =
    pipelineExisting.data?.id ??
    (
      await service
        .from("pipelines")
        .insert({ tenant_id: tenantA, name: "Timeline Sales", is_default: true })
        .select("id")
        .single()
    ).data?.id;
  assert.ok(pipelineId);

  const stageOne = await service
    .from("pipeline_stages")
    .insert({
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      name: `Timeline New ${stamp}`,
      position: 20,
    })
    .select("id, name")
    .single();
  assert.equal(stageOne.error, null, String(stageOne.error));
  const stageTwo = await service
    .from("pipeline_stages")
    .insert({
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      name: `Timeline Won ${stamp}`,
      position: 21,
    })
    .select("id, name")
    .single();
  assert.equal(stageTwo.error, null, String(stageTwo.error));
  stageOneName = stageOne.data.name;
  stageTwoName = stageTwo.data.name;

  const svc = await service
    .from("services")
    .insert({
      tenant_id: tenantA,
      name: "Haircut",
      price_cents: 5000,
      length_minutes: 60,
    })
    .select("id")
    .single();
  assert.equal(svc.error, null, String(svc.error));
  serviceId = svc.data.id;

  fullContact = await makePerson(tenantA, "Maria Santos", {
    email: `maria.${stamp}@example.com`,
    notes: "Asked about the Tuesday slot.",
  });
  emptyContact = await makePerson(tenantA, "Empty Contact");
  manyContact = await makePerson(tenantA, "Many Events");
  otherContact = await makePerson(tenantB, "Other Business Person");

  await makeVisit(tenantA, fullContact, "Haircut", "2026-12-01T09:00:00Z", "completed");
  nextVisitId = await makeVisit(
    tenantA,
    fullContact,
    "Haircut",
    "2026-12-18T09:00:00Z",
    "booked",
  );
  // A row of another business that names this person must not appear.
  await makeVisit(tenantB, fullContact, "Other business visit", "2026-12-12T09:00:00Z", "completed", null);

  overdueInvoiceToken = token();
  sentInvoiceToken = token();
  const paidInvoiceToken = token();
  const overdueInvoiceId = await makeInvoice({
    number: `INV-1-${stamp}`,
    issue_date: "2026-12-01",
    due_date: "2026-12-05",
    state: "sent",
    total_cents: 20000,
    sent_at: "2026-12-01T10:00:00Z",
    token: overdueInvoiceToken,
  });
  const sentInvoiceId = await makeInvoice({
    number: `INV-2-${stamp}`,
    issue_date: "2026-12-15",
    due_date: "2026-12-30",
    state: "sent",
    total_cents: 10000,
    sent_at: "2026-12-15T10:00:00Z",
    token: sentInvoiceToken,
  });
  const paidInvoiceId = await makeInvoice({
    number: `INV-3-${stamp}`,
    issue_date: "2026-12-10",
    due_date: "2026-12-12",
    state: "paid",
    total_cents: 5000,
    sent_at: "2026-12-10T10:00:00Z",
    paid_at: "2026-12-12T10:00:00Z",
    token: paidInvoiceToken,
  });
  const payments = await service.from("customer_invoice_payments").insert([
    {
      tenant_id: tenantA,
      invoice_id: overdueInvoiceId,
      amount_cents: 5000,
      paid_on: "2026-12-04",
      method: "cash",
    },
    {
      tenant_id: tenantA,
      invoice_id: sentInvoiceId,
      amount_cents: 4000,
      paid_on: "2026-12-15",
      method: "bank_transfer",
    },
  ]);
  assert.equal(payments.error, null, String(payments.error));
  assert.ok(paidInvoiceId);

  quoteNumber = `Q-${String(stamp).slice(-6)}`;
  const quote = await service
    .from("quotes")
    .insert({
      tenant_id: tenantA,
      contact_id: fullContact,
      service_id: serviceId,
      number: quoteNumber,
      title: "Haircut package",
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
    description: "Haircut package",
    quantity: 1,
    unit_price_cents: 7500,
    position: 0,
  });
  assert.equal(quoteLine.error, null, String(quoteLine.error));

  const messages = await service.from("messages").insert([
    {
      tenant_id: tenantA,
      contact_id: fullContact,
      channel: "email",
      direction: "outbound",
      body: FULL_BODY,
      subject: "Welcome email",
      status: "sent",
      sent_at: "2026-12-09T10:00:00Z",
      created_at: "2026-12-09T10:00:00Z",
      is_test: false,
    },
    {
      tenant_id: tenantA,
      contact_id: fullContact,
      channel: "email",
      direction: "outbound",
      body: FULL_BODY,
      subject: "Broken send",
      status: "failed",
      created_at: "2026-12-10T10:00:00Z",
      is_test: false,
    },
    {
      tenant_id: tenantA,
      contact_id: fullContact,
      channel: "email",
      direction: "outbound",
      body: FULL_BODY,
      subject: "Reminder for invoice",
      status: "failed",
      created_at: "2026-12-11T10:00:00Z",
      is_test: false,
    },
    {
      tenant_id: tenantB,
      contact_id: fullContact,
      channel: "email",
      direction: "outbound",
      body: FULL_BODY,
      subject: "Other business email",
      status: "sent",
      created_at: "2026-12-12T10:00:00Z",
      is_test: false,
    },
  ]);
  assert.equal(messages.error, null, String(messages.error));

  const held = await service.from("mail_messages").insert({
    tenant_id: tenantA,
    tenant_code: tenantA,
    address: `maria.${stamp}@example.com`,
    sender: "billing@example.com",
    subject: "Reminder for invoice",
    body_text: FULL_BODY,
    thread_key: `thread-${stamp}`,
    provider_message_id: `provider-${stamp}`,
    mail_check: {},
    state: "held",
    held_reason: "provider_refused",
    received_at: "2026-12-11T10:05:00Z",
  });
  assert.equal(held.error, null, String(held.error));

  const deal = await service
    .from("opportunities")
    .insert({
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      stage_id: stageOne.data.id,
      contact_id: fullContact,
      title: "December job",
      next_action: "Send quote",
      value_amount: 500,
      value_currency_code: "USD",
      created_at: "2026-12-08T09:00:00Z",
    })
    .select("id")
    .single();
  assert.equal(deal.error, null, String(deal.error));
  const moved = await service
    .from("opportunities")
    .update({ stage_id: stageTwo.data.id })
    .eq("id", deal.data.id)
    .eq("tenant_id", tenantA);
  assert.equal(moved.error, null, String(moved.error));

  const bulk = [];
  for (let index = 0; index < 25; index += 1) {
    const at = new Date(Date.UTC(2026, 10, 1, 10, index)).toISOString();
    bulk.push({
      tenant_id: tenantA,
      contact_id: manyContact,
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

  const reply = await service.from("email_replies").insert({
    tenant_id: tenantA,
    contact_id: fullContact,
    matched: true,
    unmatched_reason: null,
    from_email: "maria@example.com",
    from_name: "Maria Santos",
    to_address: `timeline-${stamp}@mail.example.test`,
    subject: "Re: Your quote",
    body_text: "REPLYBODY thank you",
    body_full_text: "REPLYBODY thank you",
    provider_message_id: `timeline-reply-${stamp}`,
    received_at: "2026-12-14T10:00:00Z",
  });
  assert.equal(reply.error, null, String(reply.error));
}, 30000);

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("the timeline joins notes, visits, invoices, emails, deals and stage moves", async () => {
  const result = await getContactTimelinePage(service, tenantA, fullContact, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
    bookingDetailsAvailable: true,
  });
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  const data = result.data;
  const kinds = new Set(data.entries.map((entry) => entry.kind));
  for (const kind of ["note", "visit", "invoice", "email", "deal", "pipeline"]) {
    assert.ok(kinds.has(kind), `the timeline includes ${kind}`);
  }

  const note = data.entries.find((entry) => entry.kind === "note");
  assert.ok(note?.title.includes("Asked about the Tuesday slot."));
  assert.equal(note?.href, `/contacts/${fullContact}`);

  const visit = data.entries.find((entry) => entry.kind === "visit" && entry.state === "Completed");
  assert.ok(visit, "the past visit is listed");
  assert.ok(visit.title.includes("Haircut"));
  assert.equal(visit.href, `/booking/details/${visit.href.split("/").at(-1)}`);
  const next = data.entries.find(
    (entry) => entry.kind === "visit" && entry.href === `/booking/details/${nextVisitId}`,
  );
  assert.ok(next, "the next visit is listed");
  assert.equal(next.state, "Booked");

  const overdue = data.entries.find(
    (entry) => entry.kind === "invoice" && entry.state === "Overdue",
  );
  assert.ok(overdue, "the overdue invoice is listed");
  assert.ok(overdue.detail?.includes("$150 owed"));
  assert.equal(overdue.href.startsWith("/invoices/"), true);
  assert.equal(overdue.secondaryHref?.href, `/i/${overdueInvoiceToken}`);

  const sent = data.entries.find((entry) => entry.kind === "invoice" && entry.state === "Sent");
  assert.ok(sent, "the open sent invoice is listed");
  assert.ok(sent.detail?.includes("$60 owed"));
  assert.equal(sent.secondaryHref?.href, `/i/${sentInvoiceToken}`);

  const paid = data.entries.find((entry) => entry.kind === "invoice" && entry.state === "Paid");
  assert.ok(paid, "the paid invoice is listed");
  assert.ok(paid.detail?.includes("$50 paid"));

  const sentEmail = data.entries.find(
    (entry) => entry.kind === "email" && entry.title === "Email: Welcome email",
  );
  assert.equal(sentEmail?.state, "Sent");
  assert.equal(sentEmail?.href, `/messages?c=${fullContact}`);

  const failedEmail = data.entries.find(
    (entry) => entry.kind === "email" && entry.title === "Email: Broken send",
  );
  assert.equal(failedEmail?.state, "Failed");

  const heldEmail = data.entries.find(
    (entry) => entry.kind === "email" && entry.title === "Email: Reminder for invoice",
  );
  assert.equal(heldEmail?.state, "Held");
  assert.equal(heldEmail?.href, "/held-mail");
  assert.equal(
    data.entries.filter((entry) => entry.title === "Email: Reminder for invoice").length,
    1,
    "the held row replaces its failed message duplicate",
  );

  const opened = data.entries.find((entry) => entry.kind === "deal");
  assert.ok(opened?.title.includes("December job"));
  const moved = data.entries.find((entry) => entry.kind === "pipeline");
  assert.ok(moved, "the stage move is listed");
  assert.ok(moved?.title.includes(stageTwoName));
  assert.ok(moved?.title.includes("December job"));
  assert.ok(moved?.detail?.includes(stageOneName));

  assert.deepEqual(
    data.entries.map((entry) => entry.at),
    [...data.entries.map((entry) => entry.at)].sort((left, right) => right.localeCompare(left)),
    "entries are newest first",
  );

  assert.equal(data.quotes.length, 1);
  assert.equal(data.quotes[0].id, quoteId);
  assert.equal(data.quotes[0].number, quoteNumber);
  assert.equal(data.quotes[0].href, `/quotes/${quoteId}`);
  assert.equal(data.quotes[0].statusWords, "Accepted");
  assert.equal(data.quotes[0].totalCents, 7500);
  assert.equal(data.quotes[0].currency, "USD");
  const overdueInvoice = data.invoices.find((invoice) => invoice.stateWord === "Overdue");
  assert.ok(overdueInvoice, "the overdue invoice is in the invoices list");
  assert.equal(overdueInvoice.href.startsWith("/invoices/"), true);
  assert.equal(overdueInvoice.totalCents, 20000);
  assert.equal(overdueInvoice.owedCents, 15000);
  assert.ok(data.invoices.some((invoice) => invoice.stateWord === "Paid"));
});

test("the action strip summarizes the next visit, open invoices and overdue amount", async () => {
  const result = await getContactTimelinePage(service, tenantA, fullContact, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
    bookingDetailsAvailable: true,
  });
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  const { actions } = result.data;
  assert.equal(actions.nextVisit?.id, nextVisitId);
  assert.equal(actions.nextVisit?.service, "Haircut");
  assert.equal(actions.nextVisit?.statusWords, "Booked");
  assert.equal(actions.nextVisit?.until, "In 2 days, 9:00 AM");
  assert.equal(actions.nextVisit?.href, `/booking/details/${nextVisitId}`);
  assert.equal(actions.openInvoiceCount, 2);
  assert.deepEqual(actions.openOwed, [{ currency: "USD", cents: 21000 }]);
  assert.equal(actions.overdueCount, 1);
  assert.deepEqual(actions.overdueOwed, [{ currency: "USD", cents: 15000 }]);
});

test("a contact with nothing returns the exact empty sentence and zero action cells", async () => {
  const result = await getContactTimelinePage(service, tenantA, emptyContact, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  assert.deepEqual(result.data.entries, []);
  assert.equal(CONTACT_TIMELINE_EMPTY, "Nothing has happened with this contact yet.");
  assert.equal(result.data.actions.nextVisit, null);
  assert.equal(result.data.actions.openInvoiceCount, 0);
  assert.equal(result.data.actions.overdueCount, 0);
  assert.equal(result.data.hasMore, false);
  assert.deepEqual(result.data.quotes, []);
  assert.deepEqual(result.data.invoices, []);
  assert.equal(result.data.showQuotes, true);
  assert.equal(CONTACT_LINKED_EMPTY.quotes, "No quotes linked yet.");
  assert.equal(CONTACT_LINKED_EMPTY.invoices, "No invoices linked yet.");
});

test("paging shows the first 20 newest entries then older ones", async () => {
  const first = await getContactTimelinePage(service, tenantA, manyContact, {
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
  assert.equal(first.data.entries[0].title, "Email: Bulk 24");

  const more = await getContactTimelinePage(service, tenantA, manyContact, {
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
  assert.equal(more.data.entries.at(-1)?.title, "Email: Bulk 0");
  assert.equal(new Set(more.data.entries.map((entry) => entry.key)).size, 25);
});

test("every read stays inside the business and full message bodies do not leave the reader", async () => {
  const mine = await getContactTimelinePage(service, tenantA, fullContact, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(mine.ok, true);
  if (!mine.ok || !mine.data) return;
  assert.equal(
    mine.data.entries.some((entry) => entry.title.includes("Other business")),
    false,
  );
  assert.equal(JSON.stringify(mine.data).includes(FULL_BODY), false);
  assert.equal(JSON.stringify(mine.data).includes("SECRETBODY"), false);
  assert.equal(mine.data.entries.some((entry) => entry.detail?.includes("Other business")), false);

  const crossed = await getContactTimelinePage(service, tenantA, otherContact, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(crossed.ok, true);
  if (!crossed.ok) return;
  assert.equal(crossed.data, null);

  const reversed = await getContactTimelinePage(service, tenantB, fullContact, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(reversed.ok, true);
  if (!reversed.ok) return;
  assert.equal(reversed.data, null);
});

test("a disabled feature hides its entries and the strip cell", async () => {
  const result = await getContactTimelinePage(service, tenantA, fullContact, {
    timeZone: "UTC",
    now,
    today,
    features: { hasMessages: false, hasPipeline: false, hasCalendar: false, hasQuotes: false },
  });
  assert.equal(result.ok, true);
  if (!result.ok || !result.data) return;
  assert.equal(result.data.entries.length, 1);
  assert.equal(result.data.entries[0].kind, "note");
  assert.equal(result.data.showVisits, false);
  assert.equal(result.data.showQuotes, false);
  assert.equal(result.data.showInvoices, false);
  assert.deepEqual(result.data.quotes, []);
  assert.deepEqual(result.data.invoices, []);
  assert.equal(result.data.actions.nextVisit, null);
  assert.equal(result.data.actions.openInvoiceCount, 0);
  assert.equal(
    JSON.stringify(result.data).includes("REPLYBODY"),
    false,
    "replies do not appear in the timeline when Messages is off",
  );
});

test("replies appear in the timeline only when Messages is on", async () => {
  const on = await getContactTimelinePage(service, tenantA, fullContact, {
    timeZone: "UTC",
    now,
    today,
    features: FEATURES,
  });
  assert.equal(on.ok, true);
  if (!on.ok || !on.data) return;
  const replyEntry = on.data.entries.find((entry) => entry.key.startsWith("reply-"));
  assert.ok(replyEntry, "a reply entry is present when Messages is on");
  assert.ok(replyEntry.title.includes("Reply from Maria Santos"));
  assert.ok(replyEntry.detail?.includes("REPLYBODY"));
});

test("the contact page header and linked quote and invoice cards use the shared lists", () => {
  const pageSource = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  const headerSource = readFileSync("components/client/ContactIdentityCard.tsx", "utf8");
  const blocksSource = readFileSync("components/client/ContactPageBlocks.tsx", "utf8");
  assert.match(pageSource, /showHeaderDetails/);
  assert.match(pageSource, /timeline=\{timeline\?\.ok \? timeline\.data : null\}/);
  assert.match(headerSource, /<Heading className=/);
  assert.match(headerSource, /\/companies\/\$\{company\.id\}/);
  assert.match(headerSource, /CONTACT_HEADER_EMPTY\.company/);
  assert.match(headerSource, /contact\.tags/);
  assert.match(headerSource, /touchTargets=/);
  assert.match(blocksSource, /title="Quotes"/);
  assert.match(blocksSource, /CONTACT_LINKED_EMPTY\.quotes/);
  assert.match(blocksSource, /title="Invoices"/);
  assert.match(blocksSource, /CONTACT_LINKED_EMPTY\.invoices/);
  assert.match(blocksSource, /LinkedQuoteList/);
  assert.match(blocksSource, /LinkedInvoiceList/);
  assert.match(blocksSource, /title="Open deals"/);
});
