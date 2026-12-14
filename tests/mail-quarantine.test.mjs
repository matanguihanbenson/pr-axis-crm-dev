import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * T-108, the quarantine data. A screen reads these helpers: a paged list of
 * open quarantined and refused rows with one plain reason, the sender-changed
 * marks, and a close that stores who decided what. No screen is built here.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP quarantine gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
mock.module("server-only", () => ({}));

const { closeQuarantineRow, listQuarantinePage, listSenderChangedPage } = await import(
  "@/lib/db/quarantine"
);
const { userMessage } = await import("@/lib/errors");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const password = `Quarantine-${stamp}`;
const closedByEmail = `quarantine-${stamp}@example.com`;

let tenantA;
let tenantB;
let tenantC;
let closedBy;
let otherRow;
let strangerRow;
let refusedRow;
let changedRow;

const baseTime = Date.parse("2026-12-11T12:00:00.000Z");

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `quarantine-${stamp}-${label}`,
      business_name: `Quarantine ${label} ${stamp}`,
      status: "active",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function insertMail(tenantId, input) {
  const { data, error } = await service
    .from("mail_messages")
    .insert({
      tenant_id: tenantId,
      tenant_code: `quarantine-${stamp}`,
      address: `quarantine-${stamp}@mail.example.test`,
      sender: "sender@example.com",
      subject: "Subject",
      body_text: "Body",
      thread_key: `thread-${stamp}-${crypto.randomUUID()}`,
      provider_message_id: `quarantine-${stamp}-${crypto.randomUUID()}`,
      mail_check: {},
      state: "quarantined",
      ...input,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261211000300_mail_messages.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261211000600_reply_verification.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261211000700_quarantine_data.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const user = await service.auth.admin.createUser({
    email: closedByEmail,
    password,
    email_confirm: true,
  });
  assert.equal(user.error, null, String(user.error));
  closedBy = user.data.user.id;

  tenantA = await createTenant("a");
  tenantB = await createTenant("b");
  tenantC = await createTenant("c");

  strangerRow = await insertMail(tenantA, {
    subject: "Hello from outside",
    sender: "stranger@example.com",
    received_at: new Date(baseTime).toISOString(),
  });
  await insertMail(tenantA, {
    subject: "Out of office",
    mail_check: { autoSubmitted: true },
    received_at: new Date(baseTime - 1_000).toISOString(),
  });
  refusedRow = await insertMail(tenantA, {
    subject: "Re: your message",
    state: "refused",
    refusal_reason: "token_used",
    received_at: new Date(baseTime - 2_000).toISOString(),
  });

  const changedThread = `thread-${stamp}-changed`;
  changedRow = await insertMail(tenantA, {
    state: "forwarded",
    sender: "new-address@example.com",
    sender_changed: true,
    thread_key: changedThread,
    subject: "A new address",
    received_at: new Date(baseTime - 3_000).toISOString(),
  });
  const sender = await service.from("mail_thread_senders").insert({
    tenant_id: tenantA,
    thread_key: changedThread,
    address: "old-address@example.com",
    mail_check: { spf: "pass", dkim: "pass", dmarc: "pass" },
  });
  assert.equal(sender.error, null, String(sender.error));

  otherRow = await insertMail(tenantB, {
    subject: "Another business",
    sender: "other@example.com",
    received_at: new Date(baseTime - 4_000).toISOString(),
  });
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB, tenantC]) {
    if (!tenantId) continue;
    await service.from("mail_messages").delete().eq("tenant_id", tenantId);
    await service.from("mail_thread_senders").delete().eq("tenant_id", tenantId);
    await service.from("mail_reply_tokens").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  if (closedBy) await service.auth.admin.deleteUser(closedBy);
  await db.close();
});

test("a tenant sees only its own open rows, newest first", async () => {
  const page = await listQuarantinePage(service, { tenantId: tenantA });
  assert.equal(page.ok, true);

  assert.equal(page.data.items.length, 3);
  assert.equal(page.data.items[0].id, strangerRow);
  assert.equal(page.data.items[1].subject, "Out of office");
  assert.equal(page.data.items[2].id, refusedRow);

  const ids = page.data.items.map((item) => item.id);
  assert.equal(ids.includes(otherRow), false, "another tenant's row is absent");
  assert.equal(page.data.items.every((item) => item.state !== "forwarded"), true);
});

test("the page is capped and a cursor walks the rest", async () => {
  const rows = Array.from({ length: 60 }, (_, index) => ({
    tenant_id: tenantA,
    tenant_code: `quarantine-${stamp}`,
    address: `quarantine-${stamp}@mail.example.test`,
    sender: "bulk@example.com",
    subject: `Bulk ${index}`,
    body_text: "Body",
    thread_key: `thread-${stamp}-bulk-${index}`,
    provider_message_id: `quarantine-${stamp}-bulk-${index}`,
    mail_check: {},
    state: "quarantined",
    received_at: new Date(baseTime - (index + 10) * 1_000).toISOString(),
  }));
  const inserted = await service.from("mail_messages").insert(rows);
  assert.equal(inserted.error, null, String(inserted.error));

  const first = await listQuarantinePage(service, { tenantId: tenantA });
  assert.equal(first.ok, true);
  assert.equal(first.data.items.length, 25);
  assert.ok(first.data.nextCursor);

  const huge = await listQuarantinePage(service, { tenantId: tenantA, limit: 1000 });
  assert.equal(huge.ok, true);
  assert.equal(huge.data.items.length, 50, "the cap is 50, not a thousand");

  const second = await listQuarantinePage(service, {
    tenantId: tenantA,
    cursor: first.data.nextCursor,
  });
  assert.equal(second.ok, true);
  assert.equal(second.data.items.length, 25);
  const overlap = second.data.items.filter((item) =>
    first.data.items.some((earlier) => earlier.id === item.id),
  );
  assert.equal(overlap.length, 0, "the cursor does not repeat a row");
});

test("closing a row removes it from the open list and keeps it stored", async () => {
  const before = await listQuarantinePage(service, { tenantId: tenantA, limit: 50 });
  assert.equal(before.ok, true);
  assert.ok(before.data.items.some((item) => item.id === strangerRow));

  const closed = await closeQuarantineRow(service, {
    tenantId: tenantA,
    messageId: strangerRow,
    resolution: "spam",
    closedBy,
  });
  assert.equal(closed.ok, true);
  assert.equal(closed.data, true);

  const after = await listQuarantinePage(service, { tenantId: tenantA, limit: 50 });
  assert.equal(after.ok, true);
  assert.equal(after.data.items.some((item) => item.id === strangerRow), false);

  const stored = await service
    .from("mail_messages")
    .select("state, closed_at, closed_by, resolution")
    .eq("id", strangerRow)
    .single();
  assert.equal(stored.error, null, String(stored.error));
  assert.equal(stored.data.state, "quarantined");
  assert.ok(stored.data.closed_at);
  assert.equal(stored.data.closed_by, closedBy);
  assert.equal(stored.data.resolution, "spam");
});

test("a stranger cannot close another tenant's row", async () => {
  const closed = await closeQuarantineRow(service, {
    tenantId: tenantA,
    messageId: otherRow,
    resolution: "spam",
    closedBy,
  });
  assert.equal(closed.ok, true);
  assert.equal(closed.data, false);

  const stored = await service
    .from("mail_messages")
    .select("closed_at, resolution")
    .eq("id", otherRow)
    .single();
  assert.equal(stored.error, null, String(stored.error));
  assert.equal(stored.data.closed_at, null);
  assert.equal(stored.data.resolution, null);
});

test("a refused reply shows its reason in plain words", async () => {
  const page = await listQuarantinePage(service, { tenantId: tenantA, limit: 50 });
  assert.equal(page.ok, true);
  const refused = page.data.items.find((item) => item.id === refusedRow);
  assert.ok(refused);
  assert.equal(refused.reason, "token_used");
  assert.equal(refused.reasonText, userMessage("CRM_MAIL_QUARANTINE_TOKEN_USED"));
  assert.match(refused.reasonText, /already used/);
});

test("the sender-changed marks carry the stored verified address", async () => {
  const page = await listSenderChangedPage(service, { tenantId: tenantC });
  assert.equal(page.ok, true);
  assert.equal(page.data.items.length, 0, "another tenant reads no mark");

  // tenantC exists only so the read is exercised on an empty tenant.
  const marks = await listSenderChangedPage(service, { tenantId: tenantA });
  assert.equal(marks.ok, true);
  const mark = marks.data.items.find((item) => item.id === changedRow);
  assert.ok(mark);
  assert.equal(mark.sender, "new-address@example.com");
  assert.equal(mark.verifiedAddress, "old-address@example.com");
});
