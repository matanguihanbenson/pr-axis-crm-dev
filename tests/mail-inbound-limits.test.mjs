import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * T-111, the inbound day limits. Three counts read from system_settings stop a
 * flood: the business, one sender address and the whole platform. A message a
 * limit stops is kept and marked held with the key that stopped it.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP inbound limit gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.MAIL_INBOUND_KEY = "mail-key-for-test";
process.env.PLATFORM_EMAIL_FROM = "pr-axis <onboarding@example.test>";
mock.module("server-only", () => ({}));
mock.module("@/lib/mail/providers", () => ({
  resolveMailProvider: async () => ({
    ok: true,
    provider: { name: "test", send: async () => ({ ok: true, providerMessageId: "held-test" }) },
  }),
}));

const { POST } = await import("@/app/api/mail/inbound/route");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const slug = `inbound-limit-${stamp}`;
const friend = `limit-friend-${stamp}@example.com`;
const notify = `owner-${stamp}@example.test`;

const KEYS = [
  "mail_inbound_tenant_day",
  "mail_inbound_sender_day",
  "mail_inbound_global_day",
  "mail_minute_limit",
  "mail_tenant_day_limit",
  "mail_plan_day_crm_system",
  "mail_global_day_limit",
  "mail_cost_micros",
];

const original = new Map();
let tenantId;

async function setSetting(key, value) {
  const { error } = await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
  assert.equal(error, null, String(error));
}

async function tenantToday() {
  const start = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z").toISOString();
  const { count, error } = await service
    .from("mail_messages")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .gte("received_at", start)
    .neq("state", "held");
  assert.equal(error, null, String(error));
  return count ?? 0;
}

async function globalToday() {
  const start = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z").toISOString();
  const { count, error } = await service
    .from("mail_messages")
    .select("id", { count: "exact", head: true })
    .gte("received_at", start)
    .neq("state", "held");
  assert.equal(error, null, String(error));
  return count ?? 0;
}

async function post(from, label) {
  const messageId = `inbound-limit-${stamp}-${label}`;
  const response = await POST(
    new Request("http://localhost/api/mail/inbound", {
      method: "POST",
      headers: { "content-type": "application/json", "x-mail-key": "mail-key-for-test" },
      body: JSON.stringify({
        to: `${slug}@mail.example.test`,
        from,
        subject: `Limit ${label}`,
        text: "Plain body.",
        providerMessageId: messageId,
        mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
      }),
    }),
  );
  const body = await response.json();
  const { data: row, error } = await service
    .from("mail_messages")
    .select("state, held_reason")
    .eq("provider_message_id", messageId)
    .single();
  assert.equal(error, null, String(error));
  return { body, row };
}

beforeAll(async () => {
  for (const file of [
    "20261211000300_mail_messages.sql",
    "20261211000500_mail_limits.sql",
    "20261211000600_reply_verification.sql",
    "20261211000700_quarantine_data.sql",
    "20261211000800_mail_outbox.sql",
    "20261211000900_mail_outbox_thread.sql",
    "20261211001100_quarantine_unverified.sql",
    "20261211001400_claim_outbox_retry.sql",
    "20261211001200_inbound_day_limits.sql",
  ]) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const { data } = await service.from("system_settings").select("key, value").in("key", KEYS);
  for (const row of data ?? []) original.set(row.key, row.value);

  const defaults = {
    mail_inbound_tenant_day: "500",
    mail_inbound_sender_day: "50",
    mail_inbound_global_day: "5000",
    mail_minute_limit: "10",
    mail_tenant_day_limit: "100",
    mail_plan_day_crm_system: "50",
    mail_global_day_limit: "1000",
    mail_cost_micros: "250",
  };
  for (const [key, value] of Object.entries(defaults)) await setSetting(key, value);

  const { data: tenant, error } = await service
    .from("tenants")
    .insert({
      slug,
      business_name: `Inbound Limit ${stamp}`,
      status: "active",
      timezone: "UTC",
      notify_email: notify,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenantId = tenant.id;

  const contact = await service.from("contacts").insert({
    tenant_id: tenantId,
    name: "Limit Friend",
    phone: `+1555${String(stamp).slice(-7)}`,
    email: friend,
    source: "manual",
  });
  assert.equal(contact.error, null, String(contact.error));
});

afterAll(async () => {
  if (tenantId) {
    for (const table of ["contacts", "mail_outbox", "mail_send_ledger", "mail_messages", "health_events"]) {
      await service.from(table).delete().eq("tenant_id", tenantId);
    }
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const key of KEYS) {
    if (original.has(key)) await setSetting(key, original.get(key));
    else await service.from("system_settings").delete().eq("key", key);
  }
  await db.close();
});

test("under every limit the mail is forwarded", async () => {
  const { body, row } = await post(friend, "under");
  assert.equal(row.state, "forwarded");
  assert.equal(body.delivery, "sent");
});

test("the sender day count holds the next mail from one address", async () => {
  await setSetting("mail_inbound_sender_day", "1");
  const { body, row } = await post(friend, "sender");
  assert.equal(row.state, "held", "the mail is kept");
  assert.equal(row.held_reason, "mail_inbound_sender_day", "the key that stopped it is stored");
  assert.equal(body.delivery, null, "a held mail is not forwarded");
  assert.equal(body.state, "held");
});

test("the business day count holds the next mail for that business", async () => {
  await setSetting("mail_inbound_sender_day", "50");
  await setSetting("mail_inbound_tenant_day", String(await tenantToday()));
  const { row } = await post(friend, "tenant");
  assert.equal(row.state, "held");
  assert.equal(row.held_reason, "mail_inbound_tenant_day");
});

test("the platform day count holds the next mail for every business", async () => {
  await setSetting("mail_inbound_tenant_day", "500");
  await setSetting("mail_inbound_global_day", String(await globalToday()));
  const { row } = await post(friend, "global");
  assert.equal(row.state, "held");
  assert.equal(row.held_reason, "mail_inbound_global_day");
});

test("a missing limit key holds the mail, never lets it through", async () => {
  await setSetting("mail_inbound_global_day", "5000");
  await service.from("system_settings").delete().eq("key", "mail_inbound_tenant_day");
  const { row } = await post(friend, "config");
  assert.equal(row.state, "held");
  assert.equal(row.held_reason, "config");
});
