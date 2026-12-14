import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * T-100, T-101, T-102, T-104. The inbound route reads through the guard,
 * resolves the tenant from the address, and stores one row per provider
 * message id. A message is forwarded only when the three checks pass, the
 * sender is a contact, and the message is not auto-submitted.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP mail inbound gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.MAIL_INBOUND_KEY = "mail-key-for-test";
mock.module("server-only", () => ({}));
process.env.PLATFORM_EMAIL_FROM = "pr-axis <onboarding@example.test>";

// A forwarded row now really sends, so this file uses a test provider and a
// business with a notify address of its own.
const { createTestProvider } = await import("@/lib/mail/providers/test");
const forwardProvider = createTestProvider({ ok: true, providerMessageId: "inbound-forward" });
mock.module("@/lib/mail/providers", () => ({
  resolveMailProvider: async () => ({ ok: true, provider: forwardProvider }),
}));

const { POST } = await import("@/app/api/mail/inbound/route");
const { listQuarantinedMail } = await import("@/lib/db/mail");
const { consumeReplyToken, mintReplyToken } = await import("@/lib/db/mail-tokens");
const { findVerifiedSender, recordVerifiedSender } = await import("@/lib/db/mail-senders");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const slug = `mail-qa-${stamp}`;
const friend = `friend-${stamp}@example.com`;
const stranger = `stranger-${stamp}@example.com`;
const startedAt = new Date().toISOString();

let tenantId;

function request(body, key = "mail-key-for-test") {
  return new Request("http://localhost/api/mail/inbound", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(key === null ? {} : { "x-mail-key": key }),
    },
    body: JSON.stringify(body),
  });
}

function message(overrides = {}) {
  const id = overrides.providerMessageId ?? `mail-qa-${stamp}-${crypto.randomUUID()}`;
  return {
    to: `${slug}@mail.example.test`,
    from: friend,
    subject: "Hello",
    text: "Plain body.",
    providerMessageId: id,
    mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
    ...overrides,
    providerMessageId: id,
  };
}

async function post(body, key) {
  const response = await POST(request(body, key));
  return { status: response.status, body: await response.json() };
}

async function rowFor(providerMessageId) {
  const { data, error } = await service
    .from("mail_messages")
    .select("*")
    .eq("provider_message_id", providerMessageId)
    .maybeSingle();
  assert.equal(error, null, String(error));
  return data;
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261211000300_mail_messages.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261211000600_reply_verification.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261211000700_quarantine_data.sql", "utf8"));
  for (const file of [
    "20261211000500_mail_limits.sql",
    "20261211000800_mail_outbox.sql",
    "20261211000900_mail_outbox_thread.sql",
    "20261211001100_quarantine_unverified.sql",
    "20261211001200_inbound_day_limits.sql",
    "20261211001300_mail_forward_failed.sql",
    "20261211001400_claim_outbox_retry.sql",
  ]) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const limits = {
    mail_minute_limit: "10",
    mail_tenant_day_limit: "100",
    mail_plan_day_crm_system: "50",
    mail_global_day_limit: "1000",
    mail_cost_micros: "250",
  };
  for (const [key, value] of Object.entries(limits)) {
    await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
  }

  const tenant = await service
    .from("tenants")
    .insert({
      slug,
      business_name: `Mail QA ${stamp}`,
      status: "active",
      timezone: "UTC",
      notify_email: `inbox-${stamp}@example.test`,
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  tenantId = tenant.data.id;

  const contact = await service.from("contacts").insert({
    tenant_id: tenantId,
    name: "Mail Friend",
    phone: `+1555${String(stamp).slice(-7)}`,
    email: friend,
    source: "manual",
  });
  assert.equal(contact.error, null, String(contact.error));
});

afterAll(async () => {
  await service.from("mail_messages").delete().like("provider_message_id", `mail-qa-${stamp}-%`);
  await service.from("health_events").delete().like("detail->>route", "/api/mail/inbound");
  await service
    .from("health_events")
    .delete()
    .eq("code", "CRM_TENANT_NOT_FOUND")
    .like("detail->>stage", "mail-inbound");
  if (tenantId) {
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("mail_reply_tokens").delete().eq("tenant_id", tenantId);
    await service.from("mail_thread_senders").delete().eq("tenant_id", tenantId);
    await service.from("mail_messages").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db`delete from public.health_events
    where code = 'CRM_UNAUTHORIZED' and first_seen_at >= ${startedAt}`;
  await db.close();
});

test("a wrong secret is refused and writes no row", async () => {
  const body = message({ providerMessageId: `mail-qa-${stamp}-wrong-secret` });
  const response = await post(body, "not-the-key");

  assert.equal(response.status, 401);
  assert.equal(response.body.code, "CRM_UNAUTHORIZED");
  assert.equal(await rowFor(body.providerMessageId), null);
});

test("a body over 16 KiB is refused and writes no row", async () => {
  const body = message({
    providerMessageId: `mail-qa-${stamp}-too-large`,
    text: "a".repeat(20 * 1024),
  });
  const response = await post(body);

  assert.equal(response.status, 413);
  assert.equal(response.body.code, "CRM_PAYLOAD_TOO_LARGE");
  assert.equal(await rowFor(body.providerMessageId), null);
});

test("an address that resolves to nothing is stored as failed and forwarded nowhere", async () => {
  const body = message({
    providerMessageId: `mail-qa-${stamp}-unknown-tenant`,
    to: `no-such-${stamp}@mail.example.test`,
  });
  const response = await post(body);

  assert.equal(response.status, 200);
  assert.equal(response.body.state, "failed");
  const row = await rowFor(body.providerMessageId);
  assert.ok(row);
  assert.equal(row.tenant_id, null);
  assert.equal(row.state, "failed");
  assert.equal(row.tenant_code, `no-such-${stamp}`);
});

test("a failed SPF, DKIM or DMARC result is stored as unverified", async () => {
  const body = message({
    providerMessageId: `mail-qa-${stamp}-unverified`,
    mailCheck: { spf: "pass", dkim: "fail", dmarc: "pass" },
  });
  const response = await post(body);

  assert.equal(response.body.state, "unverified");
  const row = await rowFor(body.providerMessageId);
  assert.equal(row.state, "unverified");
  assert.equal(row.tenant_id, tenantId);
});

test("a sender who is not a contact is quarantined", async () => {
  const body = message({
    providerMessageId: `mail-qa-${stamp}-stranger`,
    from: stranger,
  });
  const response = await post(body);

  assert.equal(response.body.state, "quarantined");
  const row = await rowFor(body.providerMessageId);
  assert.equal(row.state, "quarantined");

  const quarantined = await listQuarantinedMail(service, tenantId);
  assert.equal(quarantined.ok, true);
  assert.ok(quarantined.data.some((entry) => entry.provider_message_id === body.providerMessageId));
});

test("a verified message from a contact is forwarded", async () => {
  const body = message({ providerMessageId: `mail-qa-${stamp}-forward` });
  const response = await post(body);

  assert.equal(response.body.state, "forwarded");
  const row = await rowFor(body.providerMessageId);
  assert.equal(row.state, "forwarded");
  assert.equal(row.body_text, "Plain body.");
});

test("an auto-submitted message is stored and closed, never forwarded", async () => {
  const body = message({
    providerMessageId: `mail-qa-${stamp}-auto`,
    autoSubmitted: "auto-replied; from=mailer",
  });
  const response = await post(body);

  assert.equal(response.body.state, "quarantined");
  const row = await rowFor(body.providerMessageId);
  assert.equal(row.state, "quarantined");
});

test("a provider retry with the same message id writes one row", async () => {
  const body = message({ providerMessageId: `mail-qa-${stamp}-retry` });
  const first = await post(body);
  const second = await post(body);

  assert.equal(first.status, 200);
  assert.equal(first.body.duplicate, false);
  assert.equal(second.status, 200);
  assert.equal(second.body.duplicate, true);

  const { data, error } = await service
    .from("mail_messages")
    .select("id")
    .eq("provider_message_id", body.providerMessageId);
  assert.equal(error, null, String(error));
  assert.equal(data?.length, 1, "a retry writes no second row");
});

test("an unknown reply token is stored as a refusal and forwarded nowhere", async () => {
  const body = message({
    providerMessageId: `mail-qa-${stamp}-token-unknown`,
    to: `reply+${"f".repeat(32)}@mail.example.test`,
  });
  const response = await post(body);

  assert.equal(response.status, 200);
  assert.equal(response.body.state, "refused");
  const row = await rowFor(body.providerMessageId);
  assert.equal(row.state, "refused");
  assert.equal(row.refusal_reason, "token_unknown");
  assert.equal(row.tenant_id, null);
});

test("a malformed reply token is stored as a refusal", async () => {
  const body = message({
    providerMessageId: `mail-qa-${stamp}-token-bad`,
    to: "reply+not-a-token@mail.example.test",
  });
  const response = await post(body);

  assert.equal(response.body.state, "refused");
  const row = await rowFor(body.providerMessageId);
  assert.equal(row.refusal_reason, "token_invalid");
});

test("a used reply token is stored as a refusal and forwarded nowhere", async () => {
  const threadKey = `thread-${stamp}-used`;
  const minted = await mintReplyToken(service, tenantId, threadKey);
  assert.equal(minted.ok, true);
  const used = await consumeReplyToken(service, minted.data);
  assert.equal(used.ok, true);

  const body = message({
    providerMessageId: `mail-qa-${stamp}-token-used`,
    to: `reply+${minted.data}@mail.example.test`,
    threadKey,
  });
  const response = await post(body);

  assert.equal(response.body.state, "refused");
  const row = await rowFor(body.providerMessageId);
  assert.equal(row.refusal_reason, "token_used");
  assert.equal(row.tenant_id, tenantId);
});

test("a valid reply token forwards and marks a new address on the thread", async () => {
  const threadKey = `thread-${stamp}-change`;
  const oldSender = `old-${stamp}@example.com`;
  const newSender = `new-${stamp}@example.com`;

  const recorded = await recordVerifiedSender(service, {
    tenantId,
    threadKey,
    address: oldSender,
    mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
  });
  assert.equal(recorded.ok, true);

  const contact = await service.from("contacts").insert({
    tenant_id: tenantId,
    name: "New Sender",
    phone: `+1555${String(stamp).slice(-7)}2`,
    email: newSender,
    source: "manual",
  });
  assert.equal(contact.error, null, String(contact.error));

  const minted = await mintReplyToken(service, tenantId, threadKey);
  assert.equal(minted.ok, true);

  const body = message({
    providerMessageId: `mail-qa-${stamp}-token-change`,
    to: `reply+${minted.data}@mail.example.test`,
    from: newSender,
    threadKey,
  });
  const response = await post(body);

  assert.equal(response.body.state, "forwarded");
  const row = await rowFor(body.providerMessageId);
  assert.equal(row.sender_changed, true);

  const sender = await findVerifiedSender(service, tenantId, threadKey);
  assert.equal(sender.ok, true);
  assert.equal(sender.data.address, oldSender);
});

test("a client without a session cannot read the mail table", async () => {
  if (!anonKey) {
    console.log("SKIP anon mail read: no anon key.");
    return;
  }
  const anon = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data, error } = await anon.from("mail_messages").select("id").eq("tenant_id", tenantId);
  assert.equal(data?.length ?? 0, 0, error?.message ?? "no row is visible without a session");
});
