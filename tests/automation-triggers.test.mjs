import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The new automation triggers fire from the real writers: quote acceptance,
 * full invoice payment, and a deal moving to the chosen stage. Each event runs
 * only the matching automation in its own business and writes to the run log.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP automation triggers test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { createAutomation, listAutomationRuns } = await import("@/lib/db/automations");
const { createQuote, markQuote } = await import("@/lib/db/quotes");
const { answerQuoteByToken, writeQuoteLink } = await import("@/lib/db/quote-links");
const { createInvoiceFromQuote, recordCustomerInvoicePayment, setCustomerInvoiceState } =
  await import("@/lib/db/customer-invoices");
const { createOpportunity, moveOpportunity, updateOpportunity } = await import(
  "@/lib/db/opportunities"
);

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const password = `AutomationTriggers-${stamp}`;
const tenants = {};
const userIds = [];
const clients = {};
const contacts = {};
const stages = {};
let quoteAutoA;
let quoteAutoB;
let invoiceAutoA;
let invoiceAutoB;
let stageAutoA;
let stageAutoB;

function awakeTimeZone() {
  const zones = [
    "UTC",
    "America/Los_Angeles",
    "America/New_York",
    "Europe/London",
    "Asia/Manila",
    "Pacific/Auckland",
    "Pacific/Honolulu",
  ];
  const now = new Date();
  for (const zone of zones) {
    const hour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hour: "numeric",
        hourCycle: "h23",
      }).format(now),
    );
    if (hour >= 9 && hour <= 18) return zone;
  }
  return "UTC";
}

const timeZone = awakeTimeZone();
const today = new Date().toISOString().slice(0, 10);

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Automation Triggers QA ${label}`,
      slug: `automation-triggers-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}${label === "a" ? "1" : "2"}`,
      a2p_status: "not_required",
      timezone: timeZone,
      currency_code: "USD",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants[label] = data.id;
  return data.id;
}

async function createOwner(tenantId, label) {
  const email = `automation-triggers-${stamp}-${label}@example.com`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  userIds.push(created.data.user.id);

  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));

  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId })
    .eq("id", created.data.user.id);
  assert.equal(profile.error, null, String(profile.error));

  const signed = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signIn = await signed.auth.signInWithPassword({ email, password });
  assert.equal(signIn.error, null, String(signIn.error));
  clients[label] = signed;
}

async function createContact(tenantId, label) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: `Automation Trigger Person ${label}`,
      phone: `+1555${String(stamp).slice(-5)}${label === "a" ? "11" : "22"}`,
      email: `automation-trigger-person-${stamp}-${label}@example.com`,
      source: "manual",
      notes: "Existing note",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  contacts[label] = data.id;
  return data.id;
}

async function ensureStages(tenantId, count) {
  const read = async () => {
    const result = await service
      .from("pipeline_stages")
      .select("id, pipeline_id, name")
      .eq("tenant_id", tenantId)
      .order("position", { ascending: true })
      .order("id", { ascending: true });
    assert.equal(result.error, null, String(result.error));
    return result.data ?? [];
  };
  let rows = await read();
  if (rows.length < count) {
    const pipeline = await service
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantId)
      .order("position", { ascending: true })
      .limit(1)
      .single();
    assert.equal(pipeline.error, null, String(pipeline.error));
    for (let index = rows.length; index < count; index += 1) {
      const added = await service.from("pipeline_stages").insert({
        tenant_id: tenantId,
        pipeline_id: pipeline.data.id,
        name: `Trigger stage ${stamp} ${index}`,
        position: 100 + index,
      });
      assert.equal(added.error, null, String(added.error));
    }
    rows = await read();
  }
  assert.ok(rows.length >= count);
  return rows;
}

async function makeAcceptedQuote(tenantId, client, contactId, prefix) {
  const made = await createQuote(client, tenantId, {
    title: `Trigger quote ${prefix} ${stamp}`,
    contactId,
    serviceId: null,
    validUntil: "2027-12-31",
    note: null,
    lines: [{ description: "Trigger test work", quantity: 1, unitPriceCents: 10000 }],
  });
  assert.equal(made.ok, true, String(made.error));
  assert.equal(made.data.saved, true);
  const accepted = await markQuote(client, tenantId, made.data.id, "accepted", new Date(), "owner", today);
  assert.equal(accepted.ok, true, String(accepted.error));
  assert.equal(accepted.data, true);
  return made.data.id;
}

async function contactNotes(contactId) {
  const result = await service.from("contacts").select("notes").eq("id", contactId).single();
  assert.equal(result.error, null, String(result.error));
  return result.data.notes ?? "";
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261217080000_automations.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261218030000_automation_run_log.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261218050000_automation_triggers.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  await createTenant("a");
  await createTenant("b");
  await createOwner(tenants.a, "a");
  await createOwner(tenants.b, "b");
  await createContact(tenants.a, "a");
  await createContact(tenants.b, "b");
  stages.a = await ensureStages(tenants.a, 3);
  stages.b = await ensureStages(tenants.b, 2);

  quoteAutoA = await createAutomation(service, tenants.a, {
    name: "Quote accepted A",
    triggerType: "quote_accepted",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Quote accepted note A" }],
  });
  quoteAutoB = await createAutomation(service, tenants.b, {
    name: "Quote accepted B",
    triggerType: "quote_accepted",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Quote accepted note B" }],
  });
  invoiceAutoA = await createAutomation(service, tenants.a, {
    name: "Invoice paid A",
    triggerType: "invoice_paid",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Invoice paid note A" }],
  });
  invoiceAutoB = await createAutomation(service, tenants.b, {
    name: "Invoice paid B",
    triggerType: "invoice_paid",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Invoice paid note B" }],
  });
  stageAutoA = await createAutomation(service, tenants.a, {
    name: "Stage moved A",
    triggerType: "deal_stage_changed",
    triggerStageId: stages.a[1].id,
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Deal stage note A" }],
  });
  stageAutoB = await createAutomation(service, tenants.b, {
    name: "Stage moved B",
    triggerType: "deal_stage_changed",
    triggerStageId: stages.b[1].id,
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Deal stage note B" }],
  });
  for (const saved of [quoteAutoA, quoteAutoB, invoiceAutoA, invoiceAutoB, stageAutoA, stageAutoB]) {
    assert.equal(saved.ok, true, String(saved.error));
  }
}, 90_000);

afterAll(async () => {
  for (const key of Object.keys(clients)) {
    if (clients[key]) await clients[key].auth.signOut();
  }
  for (const id of userIds) await service.auth.admin.deleteUser(id);
  for (const id of Object.values(tenants)) {
    await service.from("tenants").delete().eq("id", id);
  }
  await db.close();
}, 90_000);

test("quote accepted fires for the customer link and owner mark in that business only", async () => {
  const made = await createQuote(service, tenants.a, {
    title: `Customer quote ${stamp}`,
    contactId: contacts.a,
    serviceId: null,
    validUntil: "2027-12-31",
    note: null,
    lines: [{ description: "Customer accepted work", quantity: 1, unitPriceCents: 10000 }],
  });
  assert.equal(made.ok, true, String(made.error));
  assert.equal(made.data.saved, true);
  const token = `trigger${stamp}a`.padEnd(32, "0").slice(0, 48);
  const linked = await writeQuoteLink(service, tenants.a, made.data.id, token, new Date(), today);
  assert.equal(linked.ok, true, String(linked.error));
  assert.equal(linked.data, true);

  const answered = await answerQuoteByToken(service, token, "accepted", today, new Date());
  assert.equal(answered.ok, true, String(answered.error));
  assert.equal(answered.data, "saved");

  const runsA = await listAutomationRuns(service, tenants.a, quoteAutoA.data.id);
  assert.equal(runsA.ok, true, String(runsA.error));
  assert.equal(runsA.data.length, 1);
  assert.equal(runsA.data[0].status, "ok");
  assert.equal(runsA.data[0].triggerType, "quote_accepted");
  assert.match(await contactNotes(contacts.a), /Quote accepted note A/);
  assert.equal((await listAutomationRuns(service, tenants.b, quoteAutoB.data.id)).data.length, 0);
  assert.doesNotMatch(await contactNotes(contacts.b), /Quote accepted note A/);

  const ownerQuote = await createQuote(service, tenants.a, {
    title: `Owner quote ${stamp}`,
    contactId: contacts.a,
    serviceId: null,
    validUntil: "2027-12-31",
    note: null,
    lines: [{ description: "Owner accepted work", quantity: 1, unitPriceCents: 10000 }],
  });
  assert.equal(ownerQuote.ok, true, String(ownerQuote.error));
  assert.equal(ownerQuote.data.saved, true);
  const ownerAccepted = await markQuote(
    service,
    tenants.a,
    ownerQuote.data.id,
    "accepted",
    new Date(),
    "owner",
    today,
  );
  assert.equal(ownerAccepted.ok, true, String(ownerAccepted.error));
  assert.equal(ownerAccepted.data, true);
  const afterOwner = await listAutomationRuns(service, tenants.a, quoteAutoA.data.id);
  assert.equal(afterOwner.data.length, 2);
  const repeat = await markQuote(
    service,
    tenants.a,
    ownerQuote.data.id,
    "accepted",
    new Date(),
    "owner",
    today,
  );
  assert.equal(repeat.data, true);
  assert.equal(
    (await listAutomationRuns(service, tenants.a, quoteAutoA.data.id)).data.length,
    2,
    "a repeated accepted mark does not fire again",
  );
  assert.equal((await listAutomationRuns(service, tenants.b, quoteAutoB.data.id)).data.length, 0);
}, 90_000);

test("invoice paid fires only when fully paid and not for another business", async () => {
  const quoteA = await makeAcceptedQuote(tenants.a, clients.a, contacts.a, "invoice-a");
  const madeA = await createInvoiceFromQuote(clients.a, tenants.a, quoteA, today);
  assert.equal(madeA.ok, true, String(madeA.error));
  const invoiceA = madeA.data.id;

  const sent = await setCustomerInvoiceState(clients.a, tenants.a, invoiceA, "sent");
  assert.equal(sent.ok, true, String(sent.error));
  assert.equal(sent.data, true);

  const partial = await recordCustomerInvoicePayment(clients.a, tenants.a, invoiceA, {
    amountCents: 4000,
    paidOn: today,
    method: "cash",
  });
  assert.equal(partial.ok, true, String(partial.error));
  const partialRow = await service
    .from("customer_invoices")
    .select("state")
    .eq("id", invoiceA)
    .single();
  assert.equal(partialRow.data.state, "sent");
  assert.equal(
    (await listAutomationRuns(service, tenants.a, invoiceAutoA.data.id)).data.length,
    0,
    "a part payment does not fire Invoice paid",
  );

  const final = await recordCustomerInvoicePayment(clients.a, tenants.a, invoiceA, {
    amountCents: 6000,
    paidOn: today,
    method: "cash",
  });
  assert.equal(final.ok, true, String(final.error));
  const paidRow = await service.from("customer_invoices").select("state").eq("id", invoiceA).single();
  assert.equal(paidRow.data.state, "paid");
  const runsAfterPay = await listAutomationRuns(service, tenants.a, invoiceAutoA.data.id);
  assert.equal(runsAfterPay.ok, true, String(runsAfterPay.error));
  assert.equal(runsAfterPay.data.length, 1);
  assert.equal(runsAfterPay.data[0].status, "ok");
  assert.equal(runsAfterPay.data[0].triggerType, "invoice_paid");
  assert.match(await contactNotes(contacts.a), /Invoice paid note A/);
  assert.equal(
    (await listAutomationRuns(service, tenants.b, invoiceAutoB.data.id)).data.length,
    0,
  );

  const quoteA2 = await makeAcceptedQuote(tenants.a, clients.a, contacts.a, "invoice-marked");
  const madeA2 = await createInvoiceFromQuote(clients.a, tenants.a, quoteA2, today);
  assert.equal(madeA2.ok, true, String(madeA2.error));
  const marked = await setCustomerInvoiceState(clients.a, tenants.a, madeA2.data.id, "paid");
  assert.equal(marked.ok, true, String(marked.error));
  assert.equal(marked.data, true);
  assert.equal(
    (await listAutomationRuns(service, tenants.a, invoiceAutoA.data.id)).data.length,
    2,
  );
  const repeated = await setCustomerInvoiceState(clients.a, tenants.a, madeA2.data.id, "paid");
  assert.equal(repeated.ok, true, String(repeated.error));
  assert.equal(
    (await listAutomationRuns(service, tenants.a, invoiceAutoA.data.id)).data.length,
    2,
    "marking an already paid invoice paid does not fire again",
  );
  assert.equal(
    (await listAutomationRuns(service, tenants.b, invoiceAutoB.data.id)).data.length,
    0,
  );
}, 90_000);

test("deal stage changed fires only for the chosen stage and only that business", async () => {
  const dealA = await createOpportunity(
    service,
    tenants.a,
    {
      pipelineId: stages.a[0].pipeline_id,
      stageId: stages.a[0].id,
      contactId: contacts.a,
      title: `Trigger deal A ${stamp}`,
    },
    null,
  );
  assert.equal(dealA.ok, true, String(dealA.error));

  const otherStage = await moveOpportunity(service, tenants.a, dealA.data.id, stages.a[2].id);
  assert.equal(otherStage.ok, true, String(otherStage.error));
  assert.equal(
    (await listAutomationRuns(service, tenants.a, stageAutoA.data.id)).data.length,
    0,
    "moving to a different stage does not fire",
  );

  const chosenStage = await moveOpportunity(service, tenants.a, dealA.data.id, stages.a[1].id);
  assert.equal(chosenStage.ok, true, String(chosenStage.error));
  const movedRuns = await listAutomationRuns(service, tenants.a, stageAutoA.data.id);
  assert.equal(movedRuns.ok, true, String(movedRuns.error));
  assert.equal(movedRuns.data.length, 1);
  assert.equal(movedRuns.data[0].status, "ok");
  assert.equal(movedRuns.data[0].triggerType, "deal_stage_changed");
  assert.match(await contactNotes(contacts.a), /Deal stage note A/);

  const sameStage = await moveOpportunity(service, tenants.a, dealA.data.id, stages.a[1].id);
  assert.equal(sameStage.ok, true, String(sameStage.error));
  assert.equal(
    (await listAutomationRuns(service, tenants.a, stageAutoA.data.id)).data.length,
    1,
    "moving to the same stage does not fire again",
  );

  const dealA2 = await createOpportunity(
    service,
    tenants.a,
    {
      pipelineId: stages.a[0].pipeline_id,
      stageId: stages.a[0].id,
      contactId: contacts.a,
      title: `Trigger deal A2 ${stamp}`,
    },
    null,
  );
  assert.equal(dealA2.ok, true, String(dealA2.error));
  const updated = await updateOpportunity(
    service,
    tenants.a,
    dealA2.data.id,
    { stageId: stages.a[1].id },
    null,
  );
  assert.equal(updated.ok, true, String(updated.error));
  assert.equal(
    (await listAutomationRuns(service, tenants.a, stageAutoA.data.id)).data.length,
    2,
    "changing the stage on the deal form fires too",
  );

  const dealB = await createOpportunity(
    service,
    tenants.b,
    {
      pipelineId: stages.b[0].pipeline_id,
      stageId: stages.b[0].id,
      contactId: contacts.b,
      title: `Trigger deal B ${stamp}`,
    },
    null,
  );
  assert.equal(dealB.ok, true, String(dealB.error));
  const movedB = await moveOpportunity(service, tenants.b, dealB.data.id, stages.b[1].id);
  assert.equal(movedB.ok, true, String(movedB.error));
  assert.equal(
    (await listAutomationRuns(service, tenants.b, stageAutoB.data.id)).data.length,
    1,
  );
  assert.equal(
    (await listAutomationRuns(service, tenants.a, stageAutoA.data.id)).data.length,
    2,
    "business B's stage move never fires business A's automation",
  );
  assert.match(await contactNotes(contacts.b), /Deal stage note B/);
  assert.doesNotMatch(await contactNotes(contacts.a), /Deal stage note B/);
}, 90_000);
