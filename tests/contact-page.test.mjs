import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The contact page reader: it reads one person of one business with their
 * booking, messages, deal, note and review; it reads nothing for a person with
 * nothing; and it never returns a message body past the preview limit.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP contact page gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { CONTACT_EMPTY, getContactPage, previewOf } = await import("@/lib/db/contact-page");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const FULL = "z".repeat(200);
const ENABLED = ["core_crm", "appointment", "booking_page", "instant_reply", "review_request"];

let tenantA;
let tenantB;
let fullContact;
let emptyContact;
let otherContact;
let stageName;

async function makeTenant(label) {
  const tenant = await service
    .from("tenants")
    .insert({
      business_name: `Contact page QA ${label} ${stamp}`,
      slug: `contact-page-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "1" : "2"}`,
      timezone: "Asia/Manila",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  return tenant.data.id;
}

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");

  const existingPipeline = await service
    .from("pipelines")
    .select("id")
    .eq("tenant_id", tenantA)
    .limit(1)
    .maybeSingle();
  assert.equal(existingPipeline.error, null, String(existingPipeline.error));
  const pipelineId =
    existingPipeline.data?.id ??
    (
      await service
        .from("pipelines")
        .insert({ tenant_id: tenantA, name: "Sales", is_default: true })
        .select("id")
        .single()
    ).data?.id;
  assert.ok(pipelineId, "the person has a pipeline");

  const existingStage = await service
    .from("pipeline_stages")
    .select("id, name")
    .eq("pipeline_id", pipelineId)
    .limit(1)
    .maybeSingle();
  const stageRow =
    existingStage.data ??
    (
      await service
        .from("pipeline_stages")
        .insert({ tenant_id: tenantA, pipeline_id: pipelineId, name: "Won", position: 9, is_won: true })
        .select("id, name")
        .single()
    ).data;
  assert.ok(stageRow?.id, "the pipeline has a stage");
  const stageId = stageRow.id;
  stageName = stageRow.name;

  const contacts = await service
    .from("contacts")
    .insert([
      {
        tenant_id: tenantA,
        name: "Full Person",
        phone: `+1555${String(stamp).slice(-5)}3`,
        email: `full-person-${stamp}@example.com`,
        source: "manual",
        lifecycle: "won",
        won_at: new Date().toISOString(),
        notes: "Asked about the Tuesday slot.",
        tags: ["vip"],
        booked: true,
        no_show: false,
        job_done: false,
        review_left: true,
      },
      {
        tenant_id: tenantA,
        name: "Empty Person",
        phone: `+1555${String(stamp).slice(-5)}4`,
        source: "manual",
        lifecycle: "lead",
        tags: [],
        booked: false,
        no_show: false,
        job_done: false,
        review_left: false,
      },
      {
        tenant_id: tenantB,
        name: "Other Business Person",
        phone: `+1555${String(stamp).slice(-5)}5`,
        source: "manual",
        lifecycle: "lead",
        tags: [],
        booked: false,
        no_show: false,
        job_done: false,
        review_left: false,
      },
    ])
    .select("id, name, tenant_id");
  assert.equal(contacts.error, null, String(contacts.error));
  fullContact = contacts.data.find((row) => row.name === "Full Person").id;
  emptyContact = contacts.data.find((row) => row.name === "Empty Person").id;
  otherContact = contacts.data.find((row) => row.name === "Other Business Person").id;

  const startsAt = new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString();
  const appointment = await service.from("appointments").insert({
    tenant_id: tenantA,
    contact_id: fullContact,
    title: "Booking: Full Person",
    starts_at: startsAt,
    ends_at: new Date(new Date(startsAt).getTime() + 30 * 60_000).toISOString(),
    status: "booked",
    is_test: false,
    meeting_method: { id: "phone", label: "Phone call", details: "" },
  });
  assert.equal(appointment.error, null, String(appointment.error));

  const message = await service.from("messages").insert({
    tenant_id: tenantA,
    contact_id: fullContact,
    channel: "sms",
    direction: "inbound",
    body: FULL,
    status: "delivered",
    sent_at: new Date().toISOString(),
  });
  assert.equal(message.error, null, String(message.error));

  const deal = await service.from("opportunities").insert({
    tenant_id: tenantA,
    pipeline_id: pipelineId,
    stage_id: stageId,
    contact_id: fullContact,
    title: "Tuesday slot",
    next_action: "Follow up",
    value_amount: 500,
    value_currency_code: "USD",
  });
  assert.equal(deal.error, null, String(deal.error));
  const closedDeal = await service.from("opportunities").insert({
    tenant_id: tenantA,
    pipeline_id: pipelineId,
    stage_id: stageId,
    contact_id: fullContact,
    title: "Old closed job",
    next_action: "Done",
    value_amount: 900,
    value_currency_code: "USD",
    closed_at: new Date().toISOString(),
  });
  assert.equal(closedDeal.error, null, String(closedDeal.error));

  const person = contacts.data.find((row) => row.id === fullContact);
  assert.ok(person);
  const activity = await service.from("activity_log").insert([
    {
      tenant_id: tenantA,
      actor_name: "Ana Owner",
      action: "contact.updated",
      target_type: "contact",
      target_label: "Full Person",
      created_at: "2026-12-18T10:00:00.000Z",
    },
    {
      tenant_id: tenantA,
      actor_name: "Benny Staff",
      action: "contact.updated",
      target_type: "contact",
      target_label: "Full Person",
      created_at: "2026-12-19T10:00:00.000Z",
    },
    {
      tenant_id: tenantB,
      actor_name: "Other Owner",
      action: "contact.updated",
      target_type: "contact",
      target_label: "Other Business Person",
      created_at: "2026-12-19T12:00:00.000Z",
    },
  ]);
  assert.equal(activity.error, null, JSON.stringify(activity.error));

  const mailRows = await service.from("mail_messages").insert([
    {
      tenant_id: tenantA,
      tenant_code: `cta-${stamp}`,
      address: `full-person-${stamp}@example.com`,
      sender: "customer@example.com",
      subject: "Question about the quote",
      provider_message_id: `contact-page-held-${stamp}`,
      state: "held",
      received_at: "2026-12-19T09:00:00.000Z",
    },
    {
      tenant_id: tenantA,
      tenant_code: `cta-${stamp}`,
      address: `full-person-${stamp}@example.com`,
      sender: "customer@example.com",
      subject: "Old sent email",
      provider_message_id: `contact-page-sent-${stamp}`,
      state: "forwarded",
      received_at: "2026-12-10T09:00:00.000Z",
      closed_at: "2026-12-10T09:05:00.000Z",
      resolution: "sent",
    },
    {
      tenant_id: tenantB,
      tenant_code: `ctb-${stamp}`,
      address: `full-person-${stamp}@example.com`,
      sender: "customer@example.com",
      subject: "Other business email",
      provider_message_id: `contact-page-other-${stamp}`,
      state: "held",
      received_at: "2026-12-20T09:00:00.000Z",
    },
  ]);
  assert.equal(mailRows.error, null, JSON.stringify(mailRows.error));
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("the page reads only this business's person", async () => {
  const mine = await getContactPage(service, tenantA, fullContact, ENABLED, "Asia/Manila");
  assert.equal(mine.ok, true, JSON.stringify(mine));
  assert.equal(mine.data?.contact.name, "Full Person");

  const crossed = await getContactPage(service, tenantA, otherContact, ENABLED, "Asia/Manila");
  assert.equal(crossed.ok, true);
  assert.equal(crossed.data, null);

  const reversed = await getContactPage(service, tenantB, fullContact, ENABLED, "Asia/Manila");
  assert.equal(reversed.ok, true);
  assert.equal(reversed.data, null);
});

test("a person with a booking, a message, a deal, a note and a review shows all of them", async () => {
  const page = await getContactPage(service, tenantA, fullContact, ENABLED, "Asia/Manila");
  assert.equal(page.ok, true);
  const data = page.data;
  assert.ok(data.nextBooking, "the next booking is on the page");
  assert.equal(data.nextBooking.method, "Phone call");
  assert.equal(data.nextBooking.status, "booked");
  assert.match(data.nextBooking.until, /Tomorrow|Today|In \d+ days/);
  assert.equal(data.messages.length, 1);
  assert.equal(data.deals.length, 1);
  assert.equal(data.deals.some((deal) => deal.title === "Old closed job"), false);
  assert.equal(data.deals[0].stage, stageName);
  assert.equal(data.deals[0].amount, 500);
  assert.equal(data.totals.length, 1);
  assert.equal(data.totals[0].amount, 500);
  assert.equal(data.contact.notes, "Asked about the Tuesday slot.");
  assert.deepEqual(data.tags, ["vip"]);
  assert.ok(data.status.includes("Left a review"));
  assert.ok(data.activity.some((line) => line.kind === "deal"));
  assert.ok(data.activity.some((line) => line.kind === "review"));
});

test("a person with nothing shows the six empty states", async () => {
  const page = await getContactPage(service, tenantA, emptyContact, ENABLED, "Asia/Manila");
  assert.equal(page.ok, true);
  const data = page.data;
  assert.equal(data.nextBooking, null);
  assert.deepEqual(data.messages, []);
  assert.deepEqual(data.deals, []);
  assert.equal(data.contact.notes, null);
  assert.deepEqual(data.tags, []);
  assert.deepEqual(data.activity, []);
  assert.deepEqual(data.activityLog, []);
  assert.equal(data.mail, null);
  assert.deepEqual(data.status, []);

  const sentences = Object.values(CONTACT_EMPTY);
  assert.equal(sentences.length, 9);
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

  const page = await getContactPage(service, tenantA, fullContact, ENABLED, "Asia/Manila");
  const message = page.data.messages[0];
  assert.ok(message.preview.length <= 80);
  assert.equal("body" in message, false, "the body does not leave the reader");
  assert.equal(JSON.stringify(page.data).includes(FULL), false);
});

test("the header facts, activity log and last mail come from this person's rows", async () => {
  const page = await getContactPage(service, tenantA, fullContact, ENABLED, "Asia/Manila");
  assert.equal(page.ok, true);
  const data = page.data;
  assert.ok(data);
  assert.equal(data.deals[0].stage, stageName);
  assert.equal(data.deals[0].owner, null);

  assert.equal(data.activityLog.length, 2);
  assert.deepEqual(
    data.activityLog.map((line) => line.actor),
    ["Benny Staff", "Ana Owner"],
  );
  assert.equal(
    data.activityLog[0].sentence,
    "Benny Staff updated contact Full Person.",
  );
  assert.ok(data.activityLog[0].at.startsWith("2026-12-19T10:00:00"));

  assert.ok(data.mail);
  assert.equal(data.mail.subject, "Question about the quote");
  assert.equal(data.mail.stateWords, "Held");
  assert.equal(data.mail.href, "/held-mail");
  assert.ok(data.mail.at.startsWith("2026-12-19T09:00:00"));
});

test("a user without mail or activity access sees no mail row and no log", async () => {
  const page = await getContactPage(service, tenantA, fullContact, ENABLED, "Asia/Manila", new Date(), {
    hasMessages: false,
    hasPipeline: true,
    hasMail: false,
    includeActivityLog: false,
  });
  assert.equal(page.ok, true);
  const data = page.data;
  assert.ok(data);
  assert.equal(data.mail, null);
  assert.deepEqual(data.activityLog, []);
});

test("the page shows the header facts, quick actions, activity log and email card", () => {
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  const identity = readFileSync("components/client/ContactIdentityCard.tsx", "utf8");
  const actions = readFileSync("components/client/ContactDetailActions.tsx", "utf8");
  const blocks = readFileSync("components/client/ContactPageBlocks.tsx", "utf8");

  assert.match(page, /dealStage=\{page\?\.data\?\.deals\[0\]\?\.stage \?\? null\}/);
  assert.match(page, /dealOwner=\{page\?\.data\?\.deals\[0\]\?\.owner \?\? null\}/);
  assert.match(page, /hasQuotes=\{hasQuotes\} hasCalendar=\{hasCalendar\}/);
  assert.match(page, /hasMail=\{hasMessages\}/);
  assert.match(page, /showActivity=\{can\(role, "settings.write"\)\}/);

  assert.match(identity, /Pipeline stage/);
  assert.match(identity, /No open deal/);
  assert.match(identity, /No owner/);
  for (const label of ["New quote", "New invoice", "Book a visit", "Log a note"]) {
    assert.ok(actions.includes(label), label);
  }
  assert.match(actions, /href="#contact-note"/);

  assert.match(blocks, /id="contact-note"/);
  assert.match(blocks, /title="Emails"/);
  assert.match(blocks, /CONTACT_EMPTY\.mail/);
  assert.match(blocks, /data\.mail\.href/);
  assert.match(blocks, /CONTACT_EMPTY\.activityLog/);
  assert.match(blocks, /line\.actor/);
  assert.doesNotMatch(blocks, /shadow-/);
  assert.match(blocks, /min-h-11/);
});

test("the contact page loads the linked company for every tab, not only Overview", () => {
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  assert.match(page, /record\.company_id \? getCompany\(supabase, tenantId, record\.company_id\) : null/);
  const card = page.slice(page.indexOf("<ContactIdentityCard"), page.indexOf("<ContactTabs"));
  assert.match(card, /company=\{company\?\.ok \? company\.data : null\}/);
  assert.doesNotMatch(card, /page\?\.data\?\.company/);
});

test("no read can be pointed at another business's id", async () => {
  const crossed = await getContactPage(service, tenantB, emptyContact, ENABLED, "Asia/Manila");
  assert.equal(crossed.ok, true);
  assert.equal(crossed.data, null);
  const unknown = await getContactPage(service, tenantA, crypto.randomUUID(), ENABLED, "Asia/Manila");
  assert.equal(unknown.ok, true);
  assert.equal(unknown.data, null);
});
