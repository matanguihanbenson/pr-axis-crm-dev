import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * T-111, the quarantine list. A mail that failed the SPF, DKIM or DMARC check
 * is unverified, and a person has to see it to act on it, so it sits on the
 * open quarantine list with its own reason.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP quarantine unverified gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
mock.module("server-only", () => ({}));

const { closeQuarantineRow, listQuarantinePage } = await import("@/lib/db/quarantine");
const { userMessage } = await import("@/lib/errors");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const baseTime = Date.parse("2026-12-12T09:00:00.000Z");

let tenantId;
let unverifiedId;

async function insertMail(input) {
  const { data, error } = await service
    .from("mail_messages")
    .insert({
      tenant_id: tenantId,
      tenant_code: `unverified-${stamp}`,
      address: `unverified-${stamp}@mail.example.test`,
      sender: "sender@example.com",
      subject: "Subject",
      body_text: "Body",
      thread_key: `thread-${stamp}-${crypto.randomUUID()}`,
      provider_message_id: `unverified-${stamp}-${crypto.randomUUID()}`,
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
  for (const file of [
    "20261211000300_mail_messages.sql",
    "20261211000600_reply_verification.sql",
    "20261211000700_quarantine_data.sql",
    "20261211001100_quarantine_unverified.sql",
  ]) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `unverified-${stamp}`,
      business_name: `Unverified ${stamp}`,
      status: "active",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenantId = data.id;

  unverifiedId = await insertMail({
    subject: "Failed the check",
    sender: "forged@example.com",
    state: "unverified",
    mail_check: { spf: "fail", dkim: "fail", dmarc: "fail" },
    received_at: new Date(baseTime).toISOString(),
  });
});

afterAll(async () => {
  if (tenantId) {
    await service.from("mail_messages").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("an unverified mail is on the open quarantine list with its own reason", async () => {
  const page = await listQuarantinePage(service, { tenantId });

  assert.equal(page.ok, true, String(page.error));
  const item = page.ok ? page.data.items.find((entry) => entry.id === unverifiedId) : undefined;
  assert.ok(item, "the unverified row is listed");
  assert.equal(item.state, "unverified");
  assert.equal(item.reason, "not_verified");
  assert.equal(item.reasonText, userMessage("CRM_MAIL_QUARANTINE_UNVERIFIED"));
  assert.match(item.reasonText, /sending-domain check/);
});

test("an unverified mail can be closed as spam, and then leaves the list", async () => {
  const closed = await closeQuarantineRow(service, {
    tenantId,
    messageId: unverifiedId,
    resolution: "spam",
    closedBy: null,
  });
  assert.equal(closed.ok, true, String(closed.error));
  assert.equal(closed.ok && closed.data, true);

  const page = await listQuarantinePage(service, { tenantId });
  assert.equal(page.ok, true, String(page.error));
  assert.equal(
    page.ok ? page.data.items.some((entry) => entry.id === unverifiedId) : true,
    false,
    "a closed row leaves the open list",
  );
});

test("a quarantined stranger keeps its own reason", async () => {
  const id = await insertMail({
    subject: "Stranger",
    sender: "stranger@example.com",
    received_at: new Date(baseTime - 5_000).toISOString(),
  });
  const page = await listQuarantinePage(service, { tenantId });
  assert.equal(page.ok, true, String(page.error));
  const item = page.ok ? page.data.items.find((entry) => entry.id === id) : undefined;
  assert.ok(item);
  assert.equal(item.reason, "stranger");
});
