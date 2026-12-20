import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The one send path. It reserves, builds, claims one outbox row, calls one
 * provider and records the outcome. A refused or failed send leaves no cost.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP mail send gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.MAIL_REPLY_DOMAIN = "mail.example.test";
mock.module("server-only", () => ({}));

const { sendMail } = await import("@/lib/mail/send");
const { createTestProvider } = await import("@/lib/mail/providers/test");
const { mintReplyToken, consumeReplyToken } = await import("@/lib/db/mail-tokens");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const fixedDate = new Date("2026-12-11T12:00:00.000Z");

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

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `mail-send-${stamp}-${label}`,
      business_name: `Mail Send ${label} ${stamp}`,
      status: "active",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants.set(label, data.id);
  return data.id;
}

function draft() {
  return {
    from: { address: "shop@example.com", name: "Ana's Shop" },
    to: ["customer@example.com"],
    subject: "Your booking",
    text: "Hello from the shop.",
    date: fixedDate,
  };
}

function intent(tenantId, key, extra = {}) {
  return {
    tenantId,
    reason: "test",
    messageKey: key,
    draft: draft(),
    ...extra,
  };
}

async function ledgerCount(tenantId) {
  const { count, error } = await service
    .from("mail_send_ledger")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId);
  assert.equal(error, null, String(error));
  return count;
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

  const defaults = {
    mail_minute_limit: "10",
    mail_tenant_day_limit: "100",
    mail_plan_day_crm_system: "50",
    mail_plan_day_full_automate: "500",
    mail_global_day_limit: "30",
    mail_cost_micros: "250",
    mail_warn_percent: "80",
    mail_global_paused: "false",
  };
  for (const [key, value] of Object.entries(defaults)) await setSetting(key, value);

  await createTenant("main");
  await createTenant("cap");
  await createTenant("retry");
});

afterAll(async () => {
  for (const tenantId of tenants.values()) {
    await service.from("mail_outbox").delete().eq("tenant_id", tenantId);
    await service.from("mail_send_ledger").delete().eq("tenant_id", tenantId);
    await service.from("mail_reply_tokens").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const key of SETTING_KEYS) {
    if (original.has(key)) await setSetting(key, original.get(key));
    else await service.from("system_settings").delete().eq("key", key);
  }
  await db.close();
});

test("the happy path sends one message, one ledger row and one provider call", async () => {
  const tenantId = tenants.get("main");
  const provider = createTestProvider({ ok: true, providerMessageId: "provider-1" });

  const result = await sendMail(service, intent(tenantId, `happy-${stamp}`), { provider });

  assert.equal(result.ok, true);
  assert.equal(result.duplicate, false);
  assert.equal(result.providerMessageId, "provider-1");
  assert.equal(provider.calls.length, 1);
  assert.equal(provider.calls[0].envelope.to[0], "customer@example.com");
  assert.match(provider.calls[0].raw, /^Subject: Your booking\r\n/m);
  assert.equal(await ledgerCount(tenantId), 1);

  const outbox = await service
    .from("mail_outbox")
    .select("state, provider, provider_message_id, error")
    .eq("tenant_id", tenantId)
    .eq("message_key", `happy-${stamp}`)
    .single();
  assert.equal(outbox.error, null, String(outbox.error));
  assert.equal(outbox.data.state, "sent");
  assert.equal(outbox.data.provider, "test");
  assert.equal(outbox.data.provider_message_id, "provider-1");
});

test("a cap refusal calls no provider and writes no ledger row", async () => {
  const tenantId = tenants.get("cap");
  await setSetting("mail_minute_limit", "1");
  const provider = createTestProvider();

  const first = await sendMail(service, intent(tenantId, `cap-1-${stamp}`), { provider });
  assert.equal(first.ok, true);

  const second = await sendMail(service, intent(tenantId, `cap-2-${stamp}`), { provider });
  assert.equal(second.ok, false);
  assert.equal(second.reason, "cap");
  assert.match(second.message, /reached its sending limit/);

  assert.equal(provider.calls.length, 1);
  assert.equal(await ledgerCount(tenantId), 1);
  await setSetting("mail_minute_limit", "10");
});

test("a provider refusal releases the reservation and stores the reason", async () => {
  const tenantId = tenants.get("main");
  const before = await ledgerCount(tenantId);
  const provider = createTestProvider({ ok: false, reason: "rejected", status: 422 });

  const result = await sendMail(service, intent(tenantId, `refuse-${stamp}`), { provider });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "provider");
  assert.equal(result.message, "The message did not send, so please try again in a minute.");
  assert.equal(await ledgerCount(tenantId), before, "the reservation is given back");

  const outbox = await service
    .from("mail_outbox")
    .select("state, error")
    .eq("tenant_id", tenantId)
    .eq("message_key", `refuse-${stamp}`)
    .single();
  assert.equal(outbox.error, null, String(outbox.error));
  assert.equal(outbox.data.state, "failed");
  assert.equal(outbox.data.error, "rejected (422)");

  const events = await service
    .from("health_events")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("code", "CRM_MAIL_SEND_FAILED");
  assert.equal(events.error, null, String(events.error));
  assert.ok(events.data.length >= 1);
});

test("a provider throw does not crash the caller and releases the reservation", async () => {
  const tenantId = tenants.get("main");
  const before = await ledgerCount(tenantId);
  const provider = createTestProvider(() => {
    throw new Error("network down");
  });

  const result = await sendMail(service, intent(tenantId, `throw-${stamp}`), { provider });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "provider");
  assert.equal(await ledgerCount(tenantId), before);

  const outbox = await service
    .from("mail_outbox")
    .select("state, error")
    .eq("tenant_id", tenantId)
    .eq("message_key", `throw-${stamp}`)
    .single();
  assert.equal(outbox.data.state, "failed");
  assert.equal(outbox.data.error, "threw");
});

test("a retry of the same message calls the provider once", async () => {
  const tenantId = tenants.get("retry");
  const provider = createTestProvider();
  const key = `retry-${stamp}`;

  const first = await sendMail(service, intent(tenantId, key), { provider });
  const second = await sendMail(service, intent(tenantId, key), { provider });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.equal(provider.calls.length, 1, "one provider call for one key");
  assert.equal(await ledgerCount(tenantId), 1, "the retry gives its reservation back");
});

test("a failed send can retry with the same key and calls the provider again", async () => {
  const tenantId = tenants.get("retry");
  const before = await ledgerCount(tenantId);
  const key = `failed-retry-${stamp}`;
  const bad = createTestProvider({ ok: false, reason: "rejected", status: 422 });

  const failed = await sendMail(service, intent(tenantId, key), { provider: bad });
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, "provider");

  const good = createTestProvider({ ok: true, providerMessageId: "after-failure" });
  const retried = await sendMail(service, intent(tenantId, key), { provider: good });
  assert.equal(retried.ok, true, JSON.stringify(retried));
  if (!retried.ok) return;
  assert.equal(retried.duplicate, false);
  assert.equal(bad.calls.length, 1);
  assert.equal(good.calls.length, 1, "the failed row is claimed again and reaches the provider");
  assert.equal(await ledgerCount(tenantId), before + 1, "only the sent attempt spends the cap");

  const outbox = await service
    .from("mail_outbox")
    .select("state, provider, provider_message_id, error")
    .eq("tenant_id", tenantId)
    .eq("message_key", key)
    .single();
  assert.equal(outbox.error, null, String(outbox.error));
  assert.equal(outbox.data.state, "sent");
  assert.equal(outbox.data.provider, "test");
  assert.equal(outbox.data.provider_message_id, "after-failure");
  assert.equal(outbox.data.error, null);
});

test("a spent reply token is refused before any provider call", async () => {
  const tenantId = tenants.get("main");
  const before = await ledgerCount(tenantId);
  const minted = await mintReplyToken(service, tenantId, `thread-${stamp}-spent`);
  assert.equal(minted.ok, true);
  const used = await consumeReplyToken(service, minted.data);
  assert.equal(used.ok, true);

  const provider = createTestProvider();
  const result = await sendMail(
    service,
    intent(tenantId, `spent-${stamp}`, {
      reason: "reply",
      replyToken: minted.data,
    }),
    { provider },
  );

  assert.equal(result.ok, false);
  assert.equal(result.reason, "token");
  assert.match(result.message, /already used/);
  assert.equal(provider.calls.length, 0);
  assert.equal(await ledgerCount(tenantId), before);

  const outbox = await service
    .from("mail_outbox")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("message_key", `spent-${stamp}`);
  assert.equal(outbox.data.length, 0);
});

test("a paused tenant sends nothing, and the global pause stops the rest", async () => {
  const tenantId = tenants.get("main");
  const before = await ledgerCount(tenantId);
  const provider = createTestProvider();

  const paused = await service
    .from("tenants")
    .update({ workflows_paused: true })
    .eq("id", tenantId);
  assert.equal(paused.error, null, String(paused.error));

  const tenantStopped = await sendMail(service, intent(tenantId, `paused-${stamp}`), { provider });
  assert.equal(tenantStopped.ok, false);
  assert.equal(tenantStopped.reason, "paused");

  await service.from("tenants").update({ workflows_paused: false }).eq("id", tenantId);
  await setSetting("mail_global_paused", "true");
  const globalStopped = await sendMail(service, intent(tenantId, `global-${stamp}`), { provider });
  assert.equal(globalStopped.ok, false);
  assert.equal(globalStopped.reason, "paused");

  await setSetting("mail_global_paused", "false");
  assert.equal(provider.calls.length, 0);
  assert.equal(await ledgerCount(tenantId), before);
});
