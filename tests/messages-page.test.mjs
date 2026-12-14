import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The messages page reader: one business's conversations, the thread in order,
 * a person with no message, the preview limit, the reply rule and the
 * cross-business read.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP messages page gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
const { getConversation, getConversations, needsReplyIn, previewOf, unreadIn } =
  await import("@/lib/db/conversations");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const LONG = `Booking question ${"y".repeat(180)}`;

let tenantA;
let tenantB;
let asked; // last message came in
let answered; // outbound after the inbound
let silent; // no message at all
let otherBusinessContact;

async function tenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Messages QA ${label} ${stamp}`,
      slug: `messages-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "6" : "7"}`,
      timezone: "Asia/Manila",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function person(tenantId, name, phone) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone,
      source: "manual",
      lifecycle: "lead",
      tags: [],
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function message(tenantId, contactId, direction, body, minutesAgo) {
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const row = await service.from("messages").insert({
    tenant_id: tenantId,
    contact_id: contactId,
    channel: "sms",
    direction,
    body,
    status: direction === "inbound" ? "delivered" : "sent",
    sent_at: at,
    created_at: at,
  });
  assert.equal(row.error, null, String(row.error));
}

beforeAll(async () => {
  tenantA = await tenant("a");
  tenantB = await tenant("b");
  asked = await person(tenantA, "Asked Person", `+1555${String(stamp).slice(-5)}1`);
  answered = await person(tenantA, "Answered Person", `+1555${String(stamp).slice(-5)}2`);
  silent = await person(tenantA, "Silent Person", `+1555${String(stamp).slice(-5)}3`);
  otherBusinessContact = await person(tenantB, "Other Business Person", `+1555${String(stamp).slice(-5)}4`);

  await message(tenantA, asked, "outbound", "Hello, how can I help?", 50);
  await message(tenantA, asked, "inbound", LONG, 40);
  await message(tenantA, answered, "inbound", "Is Tuesday free?", 30);
  await message(tenantA, answered, "outbound", "Yes, Tuesday at 9.", 20);
  await message(tenantB, otherBusinessContact, "inbound", "Secret other business message", 10);

  // The service role is not granted insert on team_messages, so the fixture
  // writes the row over the direct connection.

});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("only this business's messages are read", async () => {
  const mine = await getConversations(service, tenantA, "all", "");
  assert.equal(mine.ok, true);
  const names = mine.data.map((row) => row.name);
  assert.ok(names.includes("Asked Person"));
  assert.ok(names.includes("Answered Person"));
  assert.equal(names.includes("Other Business Person"), false);
  assert.equal(JSON.stringify(mine.data).includes("Secret other business message"), false);
});

test("a conversation with messages shows them in order", async () => {
  const thread = await getConversation(service, tenantA, asked, "Asia/Manila");
  assert.equal(thread.ok, true);
  assert.equal(thread.data.contact.name, "Asked Person");
  assert.equal(thread.data.messages.length, 2);
  assert.equal(thread.data.messages[0].direction, "outbound");
  assert.equal(thread.data.messages[1].direction, "inbound");
  assert.ok(
    thread.data.messages[0].at <= thread.data.messages[1].at,
    "oldest first",
  );
  assert.equal(thread.data.messages[1].body, LONG, "the thread keeps the full body");
});

test("a person with no message shows the empty state", async () => {
  const thread = await getConversation(service, tenantA, silent, "Asia/Manila");
  assert.equal(thread.ok, true);
  assert.equal(thread.data.messages.length, 0);
  const list = await getConversations(service, tenantA, "all", "Silent");
  assert.equal(list.ok, true);
  assert.deepEqual(list.data, [], "a person with no message has no conversation");
});

test("the preview cuts at the limit and the body never leaves the reader", async () => {
  assert.equal(previewOf("short line").length, 10);
  const cut = previewOf(LONG);
  assert.ok(cut.length <= 80, `preview is ${cut.length} characters`);
  assert.ok(cut.endsWith("…"));

  const list = await getConversations(service, tenantA, "all", "");
  const row = list.data.find((item) => item.name === "Asked Person");
  assert.equal("body" in row, false, "the list carries a preview only");
  assert.ok(row.preview.length <= 80);
  assert.equal(JSON.stringify(list.data).includes(LONG), false);
});

test("Needs a reply is true only when the last message came in", async () => {
  const list = await getConversations(service, tenantA, "all", "");
  const askedRow = list.data.find((row) => row.name === "Asked Person");
  const answeredRow = list.data.find((row) => row.name === "Answered Person");
  assert.equal(askedRow.needsReply, true);
  assert.equal(answeredRow.needsReply, false);
  assert.equal(askedRow.unread, 1);
  assert.equal(answeredRow.unread, 0);

  assert.equal(needsReplyIn([{ direction: "inbound" }, { direction: "outbound" }]), true);
  assert.equal(needsReplyIn([{ direction: "outbound" }, { direction: "inbound" }]), false);
  assert.equal(unreadIn([{ direction: "inbound" }, { direction: "inbound" }, { direction: "outbound" }]), 2);

  const reply = await getConversations(service, tenantA, "reply", "");
  assert.deepEqual(reply.data.map((row) => row.name), ["Asked Person"]);
});

test("a message id from another business reads nothing", async () => {
  const crossed = await getConversation(service, tenantB, asked, "Asia/Manila");
  assert.equal(crossed.ok, true);
  assert.equal(crossed.data, null);

  const otherThread = await getConversation(service, tenantA, otherBusinessContact, "Asia/Manila");
  assert.equal(otherThread.ok, true);
  assert.equal(otherThread.data, null);
});
