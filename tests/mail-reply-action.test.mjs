import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The reply action the UI calls. It reads one forwarded row of the tenant,
 * plans the reply, sends it once, and keeps the retry to one provider call.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP mail reply action: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.MAIL_REPLY_DOMAIN = "mail.example.test";
process.env.PLATFORM_EMAIL_FROM = "shop@example.com";
mock.module("server-only", () => ({}));

const { replyToMail } = await import("@/lib/mail/reply-action");
const { createTestProvider } = await import("@/lib/mail/providers/test");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const fixedNow = new Date("2026-12-11T12:00:00.000Z");

const SETTING_KEYS = [
  "mail_minute_limit",
  "mail_tenant_day_limit",
  "mail_plan_day_crm_system",
  "mail_plan_day_full_automate",
  "mail_global_day_limit",
  "mail_cost_micros",
  "mail_warn_percent",
  "mail_global_paused",
];
const original = new Map();
const tenants = new Map();

async function setSetting(key, value) {
  const { error } = await service
    .from("system_settings")
    .upsert({ key, value }, { onConflict: "key" });
  assert.equal(error, null, String(error));
}

async function createTenant(label, businessName) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `mail-reply-${stamp}-${label}`,
      business_name: businessName,
      status: "active",
      timezone: "UTC",
    })
    .select("id, slug")
    .single();
  assert.equal(error, null, String(error));
  tenants.set(label, data);
  return data;
}

async function createMail(tenant, label, state = "forwarded") {
  const threadKey = `thread-${stamp}-${label}`;
  const { data, error } = await service
    .from("mail_messages")
    .insert({
      tenant_id: tenant.id,
      tenant_code: tenant.slug,
      address: `inbound-${stamp}-${label}@mail.example.test`,
      sender: "customer@example.com",
      subject: `Quote ${label}`,
      body_text: "Can you do this on Friday?",
      thread_key: threadKey,
      provider_message_id: `qa-reply-${stamp}-${label}`,
      mail_check: { spf: "pass", dkim: "pass", dmarc: "pass" },
      state,
    })
    .select("id, thread_key")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

async function addVerifiedSender(tenant, threadKey) {
  const { error } = await service.from("mail_thread_senders").insert({
    tenant_id: tenant.id,
    thread_key: threadKey,
    address: "customer@example.com",
    mail_check: { spf: "pass", dkim: "pass", dmarc: "pass" },
  });
  assert.equal(error, null, String(error));
}

beforeAll(async () => {
  for (const file of [
    "20261211000300_mail_messages.sql",
    "20261211000500_mail_limits.sql",
    "20261211000600_reply_verification.sql",
    "20261211000700_quarantine_data.sql",
    "20261211000800_mail_outbox.sql",
    "20261211000900_mail_outbox_thread.sql",
    "20261211001400_claim_outbox_retry.sql",
  ]) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const { data } = await service
    .from("system_settings")
    .select("key, value")
    .in("key", SETTING_KEYS);
  for (const row of data ?? []) original.set(row.key, row.value);

  for (const [key, value] of Object.entries({
    mail_minute_limit: "10",
    mail_tenant_day_limit: "100",
    mail_plan_day_crm_system: "50",
    mail_plan_day_full_automate: "500",
    mail_global_day_limit: "30",
    mail_cost_micros: "250",
    mail_warn_percent: "80",
    mail_global_paused: "false",
  })) {
    await setSetting(key, value);
  }

  tenants.set("main", await createTenant("main", "Ana's Shop"));
  tenants.set("other", await createTenant("other", "Other Shop"));
});

afterAll(async () => {
  for (const tenant of tenants.values()) {
    await service.from("mail_outbox").delete().eq("tenant_id", tenant.id);
    await service.from("mail_send_ledger").delete().eq("tenant_id", tenant.id);
    await service.from("mail_reply_tokens").delete().eq("tenant_id", tenant.id);
    await service.from("mail_thread_senders").delete().eq("tenant_id", tenant.id);
    await service.from("mail_messages").delete().eq("tenant_id", tenant.id);
    await service.from("health_events").delete().eq("tenant_id", tenant.id);
    await service.from("tenants").delete().eq("id", tenant.id);
  }
  for (const key of SETTING_KEYS) {
    if (original.has(key)) await setSetting(key, original.get(key));
    else await service.from("system_settings").delete().eq("key", key);
  }
  await db.close();
});

test("a forwarded mail gets one reply, with a token and one provider call", async () => {
  const tenant = tenants.get("main");
  const mail = await createMail(tenant, "happy");
  await addVerifiedSender(tenant, mail.thread_key);
  const provider = createTestProvider({ ok: true, providerMessageId: "reply-1" });

  const result = await replyToMail(
    service,
    { tenantId: tenant.id, mailId: mail.id, text: "Yes, Friday works." },
    { provider, now: fixedNow },
  );

  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.duplicate, false);
  assert.equal(provider.calls.length, 1);
  assert.equal(provider.calls[0].envelope.to[0], "customer@example.com");
  assert.match(provider.calls[0].from, /^"Ana's Shop" <shop@example\.com>$/);
  assert.match(provider.calls[0].raw, /^Reply-To: reply\+[0-9a-f]{32}@mail\.example\.test\r$/m);
  assert.match(provider.calls[0].raw, /^Subject: Re: Quote happy\r$/m);

  const outbox = await service
    .from("mail_outbox")
    .select("state, reason, thread_key, message_key, provider_message_id")
    .eq("tenant_id", tenant.id)
    .eq("message_key", `reply:${mail.id}`)
    .single();
  assert.equal(outbox.error, null, String(outbox.error));
  assert.equal(outbox.data.state, "sent");
  assert.equal(outbox.data.reason, "reply");
  assert.equal(outbox.data.thread_key, mail.thread_key);
  assert.equal(outbox.data.provider_message_id, "reply-1");

  const tokens = await service
    .from("mail_reply_tokens")
    .select("id")
    .eq("tenant_id", tenant.id);
  assert.equal(tokens.data.length, 1);
});

test("a retry of the same mail sends nothing twice", async () => {
  const tenant = tenants.get("main");
  const mail = await createMail(tenant, "retry");
  await addVerifiedSender(tenant, mail.thread_key);
  const provider = createTestProvider();

  const first = await replyToMail(
    service,
    { tenantId: tenant.id, mailId: mail.id, text: "First." },
    { provider, now: fixedNow },
  );
  const second = await replyToMail(
    service,
    { tenantId: tenant.id, mailId: mail.id, text: "Second." },
    { provider, now: fixedNow },
  );

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.equal(provider.calls.length, 1);
});

test("a quarantined mail gets no reply and no provider call", async () => {
  const tenant = tenants.get("main");
  const mail = await createMail(tenant, "quarantined", "quarantined");
  await addVerifiedSender(tenant, mail.thread_key);
  const provider = createTestProvider();

  const result = await replyToMail(
    service,
    { tenantId: tenant.id, mailId: mail.id, text: "Hello." },
    { provider, now: fixedNow },
  );

  assert.equal(result.ok, false);
  assert.equal(result.reason, "not_forwarded");
  assert.equal(provider.calls.length, 0);
});

test("another tenant's mail id is not found and sends nothing", async () => {
  const main = tenants.get("main");
  const other = tenants.get("other");
  const mail = await createMail(main, "cross");
  await addVerifiedSender(main, mail.thread_key);
  const provider = createTestProvider();

  const result = await replyToMail(
    service,
    { tenantId: other.id, mailId: mail.id, text: "Hello." },
    { provider, now: fixedNow },
  );

  assert.equal(result.ok, false);
  assert.equal(result.reason, "not_found");
  assert.equal(provider.calls.length, 0);
});

test("an empty reply is refused before any read of the mail", async () => {
  const tenant = tenants.get("main");
  const provider = createTestProvider();

  const result = await replyToMail(
    service,
    { tenantId: tenant.id, mailId: crypto.randomUUID(), text: "   " },
    { provider, now: fixedNow },
  );

  assert.equal(result.ok, false);
  assert.equal(result.reason, "validation");
  assert.equal(provider.calls.length, 0);
});
