import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The ask action. The mail sender is stubbed, so no real mail leaves; every
 * other step is the real database: the request row, the message row and the
 * request date on the person.
 */

let sendCalls = [];
let sendOutcome = "ok";
let failFor = new Set();

mock.module("@/lib/mail/send", () => ({
  sendMail: async (_admin, intent) => {
    sendCalls.push({
      tenantId: intent.tenantId,
      reason: intent.reason,
      messageKey: intent.messageKey,
      to: intent.draft.to,
      subject: intent.draft.subject,
      text: intent.draft.text,
    });
    const recipients = Array.isArray(intent.draft.to) ? intent.draft.to : [intent.draft.to];
    if (sendOutcome === "fail" || recipients.some((to) => failFor.has(to))) {
      return { ok: false, reason: "provider", message: "The message did not send, so please try again in a minute." };
    }
    return { ok: true, outboxId: crypto.randomUUID(), providerMessageId: "stub-1", duplicate: false };
  },
}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP reviews ask gate: Supabase environment is not set.");
  process.exit(0);
}

const {
  REVIEW_EMPTY,
  askAllLabel,
  askAllQuestion,
  getReviewsContent,
  listServedUnasked,
  reviewRequestBody,
} = await import("@/lib/db/reviews");
const { askAllForReview, askForReview } = await import("@/app/(client)/reviews/ask");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const NOW = new Date("2026-12-14T04:00:00Z");
const ZONE = "Asia/Manila";

let tenant;
let unasked;
let alreadyAsked;
let notDone;
let unaskedEmail;
let askedEmail;

async function makePerson(name, phone, extra) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenant.id,
      name,
      phone,
      email: `${name.toLowerCase().replace(/\W+/g, "-")}-${stamp}@example.com`,
      source: "manual",
      lifecycle: "won",
      won_at: "2026-10-01T00:00:00Z",
      custom_fields: {},
      tags: [],
      replied: false,
      booked: true,
      no_show: false,
      review_left: false,
      job_done: false,
      review_link_sent_at: null,
      ...extra,
    })
    .select("id, email")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data;
}

beforeAll(async () => {
  const created = await service
    .from("tenants")
    .insert({
      business_name: `Ask QA ${stamp}`,
      slug: `ask-qa-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone: ZONE,
      review_mode: "google",
      review_link: "https://g.page/r/ask-qa",
      a2p_status: "not_required",
    })
    .select("id, business_name, review_link, timezone, workflows_paused")
    .single();
  assert.equal(created.error, null, String(created.error));
  tenant = created.data;

  const unaskedRow = await makePerson("Ana Unasked", `+1888${String(stamp).slice(-7)}1`, {
    job_done: true,
  });
  unasked = unaskedRow.id;
  unaskedEmail = unaskedRow.email;
  const askedRow = await makePerson("Ben Asked", `+1888${String(stamp).slice(-7)}2`, {
    job_done: true,
    review_link_sent_at: "2026-11-20T02:00:00Z",
  });
  alreadyAsked = askedRow.id;
  askedEmail = askedRow.email;
  notDone = (await makePerson("Cara Not Done", `+1888${String(stamp).slice(-7)}3`, {})).id;

  const appointment = await service.from("appointments").insert({
    tenant_id: tenant.id,
    contact_id: unasked,
    title: "Visit",
    starts_at: "2026-12-01T02:00:00Z",
    ends_at: "2026-12-01T03:00:00Z",
    status: "completed",
    is_test: false,
  });
  assert.equal(appointment.error, null, String(appointment.error));
});

afterAll(async () => {
  if (tenant?.id) {
    await service.from("audit_log").delete().eq("tenant_id", tenant.id);
    await service.from("tenants").delete().eq("id", tenant.id);
  }
});

test("a person with a job done and no request appears, one with a request does not", async () => {
  const block = await listServedUnasked(service, tenant.id, NOW);
  assert.equal(block.ok, true, JSON.stringify(block.error?.detail ?? block.error));
  assert.deepEqual(block.data.map((row) => row.id), [unasked]);
  assert.equal(new Date(block.data[0].jobDoneAt).toISOString(), "2026-12-01T02:00:00.000Z");
  assert.equal(block.data[0].jobDoneWords, "13 days ago");
  assert.equal(block.data.some((row) => row.id === alreadyAsked), false);
});

test("a person with no job done does not appear", async () => {
  const block = await listServedUnasked(service, tenant.id, NOW);
  assert.equal(block.data.some((row) => row.id === notDone), false);
});

test("the send records the request so the row leaves the block", async () => {
  sendCalls = [];
  sendOutcome = "ok";
  const result = await askForReview(service, {
    tenant,
    contactId: unasked,
    from: "reviews@pr-axis.test",
    now: NOW,
  });
  assert.equal(result.status, "sent", JSON.stringify(result));
  assert.equal(result.message, "Asked Dec 14, 12:00 PM");
  assert.equal(sendCalls.length, 1);
  assert.equal(sendCalls[0].reason, "review");
  assert.deepEqual(sendCalls[0].to, [unaskedEmail]);
  assert.equal(sendCalls[0].messageKey, `review:${unasked}:2026-12-14`);
  assert.equal(sendCalls[0].subject.includes(`Ask QA ${stamp}`), true);
  assert.equal(sendCalls[0].text.includes("https://g.page/r/ask-qa"), true);

  const block = await listServedUnasked(service, tenant.id, NOW);
  assert.equal(block.data.some((row) => row.id === unasked), false, "the row left the block");

  const page = await getReviewsContent(service, tenant.id, "all", ZONE, NOW);
  assert.equal(page.data.rows.some((row) => row.id === unasked), true, "it is in the requests list");
  assert.equal(page.data.rows.find((row) => row.id === unasked).answered, false);

  const message = await service
    .from("messages")
    .select("direction, channel, status, body, subject, contact_id, is_test")
    .eq("tenant_id", tenant.id)
    .eq("contact_id", unasked)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  assert.equal(message.error, null, String(message.error));
  assert.equal(message.data.direction, "outbound");
  assert.equal(message.data.channel, "email");
  assert.equal(message.data.status, "sent");
  assert.equal(message.data.is_test, false);
  assert.equal(message.data.body, sendCalls[0].text);
});

test("a failed send leaves the row and says so", async () => {
  const other = await makePerson("Dana Fails", `+1888${String(stamp).slice(-7)}4`, {
    job_done: true,
  });
  sendCalls = [];
  sendOutcome = "fail";
  const result = await askForReview(service, {
    tenant,
    contactId: other.id,
    from: "reviews@pr-axis.test",
    now: NOW,
  });
  assert.equal(result.status, "failed");
  assert.equal(
    result.message,
    "The message did not send, so please try again in a minute.",
  );
  assert.equal(sendCalls.length, 1);

  const block = await listServedUnasked(service, tenant.id, NOW);
  assert.equal(block.data.some((row) => row.id === other.id), true, "the row stays");
  const contact = await service
    .from("contacts")
    .select("review_link_sent_at")
    .eq("id", other.id)
    .single();
  assert.equal(contact.data.review_link_sent_at, null, "no request is recorded");
  const message = await service
    .from("messages")
    .select("status")
    .eq("tenant_id", tenant.id)
    .eq("contact_id", other.id)
    .single();
  assert.equal(message.data.status, "failed");
  sendOutcome = "ok";
});

test("two presses send once", async () => {
  const once = await makePerson("Eli Twice", `+1888${String(stamp).slice(-7)}5`, {
    job_done: true,
  });
  sendCalls = [];
  const first = await askForReview(service, {
    tenant,
    contactId: once.id,
    from: "reviews@pr-axis.test",
    now: NOW,
  });
  const second = await askForReview(service, {
    tenant,
    contactId: once.id,
    from: "reviews@pr-axis.test",
    now: NOW,
  });
  assert.equal(first.status, "sent");
  assert.equal(second.status, "already");
  assert.equal(second.message, "Already asked today.");
  assert.equal(sendCalls.length, 1, "the second press sent nothing");
});

test("Ask all names the count and continues after a failure", async () => {
  const first = await makePerson("Fay One", `+1888${String(stamp).slice(-7)}6`, { job_done: true });
  const second = await makePerson("Gus Two", `+1888${String(stamp).slice(-7)}7`, { job_done: true });
  const third = await makePerson("Hana Three", `+1888${String(stamp).slice(-7)}8`, { job_done: true });
  sendCalls = [];
  failFor = new Set([first.email]);

  const result = await askAllForReview(service, {
    tenant,
    contactIds: [first.id, second.id, third.id],
    from: "reviews@pr-axis.test",
    now: NOW,
  });
  assert.equal(result.count, 3);
  assert.equal(result.sent, 2);
  assert.equal(result.failed, 1);
  assert.deepEqual(
    result.results.map((row) => row.status),
    ["failed", "sent", "sent"],
    "one failure did not stop the rest",
  );
  assert.equal(sendCalls.length, 3, "each person was attempted once");
  assert.equal(askAllLabel(3), "Ask all 3");
  assert.equal(askAllLabel(1), "Ask all 1");
  assert.equal(askAllQuestion(3), "Ask 3 people for a review?");
  assert.equal(askAllQuestion(1), "Ask 1 person for a review?");
  failFor = new Set();
});

test("the request email uses the business name and its review link", async () => {
  const body = reviewRequestBody({
    firstName: "Ana",
    businessName: "Ask QA",
    reviewLink: "https://g.page/r/ask-qa",
  });
  assert.equal(body.includes("Hi Ana"), true);
  assert.equal(body.includes("Ask QA"), true);
  assert.equal(body.includes("https://g.page/r/ask-qa"), true);
  assert.equal(REVIEW_EMPTY.unasked, "Everyone you served has been asked for a review.");
});
