import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * T-111, the forward rule. A mail that passed every inbound check goes out
 * through the one send path to the business's notify address. A delivery that
 * fails is recorded as a failure, not as done.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP mail forward gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.MAIL_INBOUND_KEY = "mail-key-for-test";
process.env.PLATFORM_EMAIL_FROM = "pr-axis <onboarding@example.test>";
mock.module("server-only", () => ({}));

const { createTestProvider } = await import("@/lib/mail/providers/test");
let providerMode = "ok";
const sharedProvider = createTestProvider(() =>
  providerMode === "ok"
    ? { ok: true, providerMessageId: "forward-1" }
    : { ok: false, reason: "down", status: 503 },
);
mock.module("@/lib/mail/providers", () => ({
  resolveMailProvider: async () => ({ ok: true, provider: sharedProvider }),
}));

const { POST } = await import("@/app/api/mail/inbound/route");
const { deliverForward } = await import("@/lib/mail/forward-delivery");
const { FORWARD_ADDRESS_REFUSAL } = await import("@/lib/mail/forward");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const slug = `mail-forward-${stamp}`;
const notify = `owner-${stamp}@example.test`;
const friend = `friend-${stamp}@example.com`;

const SETTING_KEYS = [
  "mail_minute_limit",
  "mail_tenant_day_limit",
  "mail_plan_day_crm_system",
  "mail_global_day_limit",
  "mail_cost_micros",
];

const original = new Map();
let tenantId;
let quietTenantId;

async function setSetting(key, value) {
  const { error } = await service
    .from("system_settings")
    .upsert({ key, value }, { onConflict: "key" });
  assert.equal(error, null, String(error));
}

async function makeTenant(label, email) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `${slug}-${label}`,
      business_name: `Forward QA ${label} ${stamp}`,
      status: "active",
      timezone: "UTC",
      notify_email: email,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function forwardedRow(id, messageId) {
  const { data, error } = await service
    .from("mail_messages")
    .insert({
      tenant_id: id,
      tenant_code: slug,
      address: `${slug}@mail.example.test`,
      sender: friend,
      subject: "Hello from a friend",
      body_text: "Plain body.",
      thread_key: messageId,
      provider_message_id: messageId,
      mail_check: { spf: "pass", dkim: "pass", dmarc: "pass" },
      state: "forwarded",
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

beforeAll(async () => {
  for (const file of [
    "20261211000300_mail_messages.sql",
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

  const { data } = await service.from("system_settings").select("key, value").in("key", SETTING_KEYS);
  for (const row of data ?? []) original.set(row.key, row.value);

  const defaults = {
    mail_minute_limit: "10",
    mail_tenant_day_limit: "100",
    mail_plan_day_crm_system: "50",
    mail_global_day_limit: "1000",
    mail_cost_micros: "250",
  };
  for (const [key, value] of Object.entries(defaults)) await setSetting(key, value);

  tenantId = await makeTenant("main", notify);
  quietTenantId = await makeTenant("quiet", null);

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
  for (const id of [tenantId, quietTenantId].filter(Boolean)) {
    await service.from("contacts").delete().eq("tenant_id", id);
    await service.from("mail_outbox").delete().eq("tenant_id", id);
    await service.from("mail_send_ledger").delete().eq("tenant_id", id);
    await service.from("mail_messages").delete().eq("tenant_id", id);
    await service.from("health_events").delete().eq("tenant_id", id);
    await service.from("tenants").delete().eq("id", id);
  }
  for (const key of SETTING_KEYS) {
    if (original.has(key)) await setSetting(key, original.get(key));
    else await service.from("system_settings").delete().eq("key", key);
  }
  await db.close();
});

test("the inbound route sends a forwarded mail to the business address", async () => {
  const messageId = `mail-forward-${stamp}-route`;
  const response = await POST(
    new Request("http://localhost/api/mail/inbound", {
      method: "POST",
      headers: { "content-type": "application/json", "x-mail-key": "mail-key-for-test" },
      body: JSON.stringify({
        to: `${slug}-main@mail.example.test`,
        from: friend,
        subject: "Hello from a friend",
        text: "Plain body.",
        providerMessageId: messageId,
        mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
      }),
    }),
  );
  const body = await response.json();

  assert.equal(body.state, "forwarded");
  assert.equal(body.delivery, "sent", "the route reports a real send");
  assert.equal(sharedProvider.calls.length, 1, "the provider was called once");
  const sent = sharedProvider.calls[0];
  assert.equal(sent.envelope.to[0], notify, "the message goes to the business address");
  assert.equal(sent.envelope.from, "onboarding@example.test", "the platform sender sends it");
  assert.match(sent.subjectText, /^Fwd: Hello from a friend$/);
  assert.match(sent.raw, /^Auto-Submitted: auto-forwarded\r\n/m);
  assert.equal(sent.headers["Auto-Submitted"], "auto-forwarded");

  const outbox = await service
    .from("mail_outbox")
    .select("state, provider_message_id")
    .eq("tenant_id", tenantId)
    .eq("message_key", `forward:${messageId}`)
    .single();
  assert.equal(outbox.error, null, String(outbox.error));
  assert.equal(outbox.data.state, "sent");
  assert.equal(outbox.data.provider_message_id, "forward-1");
});

test("a forward to an address not on the business list is refused with its sentence", async () => {
  const row = await forwardedRow(tenantId, `mail-forward-${stamp}-unlisted`);
  const provider = createTestProvider({ ok: true, providerMessageId: "never" });

  const sent = await deliverForward(service, { tenantId, row, to: friend }, { provider });

  assert.equal(sent.ok, false);
  assert.equal(sent.reason, "address_not_allowed");
  assert.equal(sent.message, FORWARD_ADDRESS_REFUSAL);
  assert.equal(sent.message, "Add this address before you forward to it.");
  assert.equal(provider.calls.length, 0, "no provider is called for an unlisted address");
  const outbox = await service
    .from("mail_outbox")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("message_key", `forward:${row.provider_message_id}`);
  assert.equal(outbox.error, null, String(outbox.error));
  assert.equal(outbox.data.length, 0, "no outbox row is made for an unlisted address");
});

test("a forward to the listed address goes out once", async () => {
  const row = await forwardedRow(tenantId, `mail-forward-${stamp}-listed`);
  const provider = createTestProvider({ ok: true, providerMessageId: "listed-once" });

  const first = await deliverForward(service, { tenantId, row, to: notify }, { provider });
  const second = await deliverForward(service, { tenantId, row, to: notify }, { provider });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.ok && second.duplicate, true);
  assert.equal(provider.calls.length, 1, "the listed address gets the mail once");
  assert.equal(provider.calls[0].envelope.to[0], notify);
  assert.match(provider.calls[0].raw, /^Auto-Submitted: auto-forwarded\r\n/m);
});

test("an auto-forwarded reply is quarantined and starts no loop", async () => {
  const messageId = `mail-forward-${stamp}-auto-forwarded`;
  const callsBefore = sharedProvider.calls.length;
  const response = await POST(
    new Request("http://localhost/api/mail/inbound", {
      method: "POST",
      headers: { "content-type": "application/json", "x-mail-key": "mail-key-for-test" },
      body: JSON.stringify({
        to: `${slug}-main@mail.example.test`,
        from: friend,
        subject: "Automatic reply",
        text: "Out of office.",
        providerMessageId: messageId,
        mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
        autoSubmitted: "auto-forwarded",
      }),
    }),
  );
  const body = await response.json();

  assert.equal(body.state, "quarantined");
  assert.equal(sharedProvider.calls.length, callsBefore, "no forward is sent");
  const row = await service
    .from("mail_messages")
    .select("state")
    .eq("provider_message_id", messageId)
    .single();
  assert.equal(row.error, null, String(row.error));
  assert.equal(row.data.state, "quarantined");
});

test("a failed forward stops reading forwarded and a retry sends it", async () => {
  const messageId = `mail-forward-${stamp}-retry-route`;
  const post = () =>
    POST(
      new Request("http://localhost/api/mail/inbound", {
        method: "POST",
        headers: { "content-type": "application/json", "x-mail-key": "mail-key-for-test" },
        body: JSON.stringify({
          to: `${slug}-main@mail.example.test`,
          from: friend,
          subject: "Hello again",
          text: "Plain body.",
          providerMessageId: messageId,
          mailCheck: { spf: "pass", dkim: "pass", dmarc: "pass" },
        }),
      }),
    );

  providerMode = "fail";
  const callsBefore = sharedProvider.calls.length;
  const failedResponse = await post();
  const failedBody = await failedResponse.json();

  assert.equal(failedResponse.status, 503, "the provider is told the forward did not go");
  assert.equal(failedBody.delivery, "failed");
  const stored = await service
    .from("mail_messages")
    .select("state")
    .eq("provider_message_id", messageId)
    .single();
  assert.equal(stored.error, null, String(stored.error));
  assert.equal(stored.data.state, "forward_failed", "the row does not read as sent");
  assert.equal(sharedProvider.calls.length, callsBefore + 1);

  providerMode = "ok";
  const retried = await post();
  const retriedBody = await retried.json();

  assert.equal(retried.status, 200, JSON.stringify(retriedBody));
  assert.equal(retriedBody.duplicate, true);
  assert.equal(retriedBody.delivery, "sent");
  assert.equal(sharedProvider.calls.length, callsBefore + 2, "the retry really sends");

  const after = await service
    .from("mail_messages")
    .select("state")
    .eq("provider_message_id", messageId)
    .single();
  assert.equal(after.data.state, "forwarded");

  const third = await post();
  assert.equal(third.status, 200);
  assert.equal(
    sharedProvider.calls.length,
    callsBefore + 2,
    "a retry after a good send sends nothing twice",
  );
});

test("a provider refusal is recorded as a failure, not as done", async () => {
  const row = await forwardedRow(tenantId, `mail-forward-${stamp}-refused`);
  const provider = createTestProvider({ ok: false, reason: "rejected", status: 422 });

  const sent = await deliverForward(service, { tenantId, row }, { provider });

  assert.equal(sent.ok, false);
  const outbox = await service
    .from("mail_outbox")
    .select("state, error")
    .eq("tenant_id", tenantId)
    .eq("message_key", `forward:${row.provider_message_id}`)
    .single();
  assert.equal(outbox.error, null, String(outbox.error));
  assert.equal(outbox.data.state, "failed", "the failed send is kept as a failure");
  assert.match(outbox.data.error, /rejected/);

  const event = await service
    .from("health_events")
    .select("code, detail")
    .eq("tenant_id", tenantId)
    .eq("code", "CRM_MAIL_SEND_FAILED")
    .like("detail->>stage", "mail-forward")
    .limit(1);
  assert.equal(event.error, null, String(event.error));
  assert.equal(event.data.length, 1, "the failure is a counted health event");
});

test("a business with no forward address sends nothing and records why", async () => {
  const row = await forwardedRow(quietTenantId, `mail-forward-${stamp}-quiet`);
  const provider = createTestProvider({ ok: true, providerMessageId: "never" });

  const sent = await deliverForward(service, { tenantId: quietTenantId, row }, { provider });

  assert.equal(sent.ok, false);
  assert.equal(sent.reason, "no_forward_address");
  assert.equal(provider.calls.length, 0, "no provider call without an address");
  const outbox = await service
    .from("mail_outbox")
    .select("id")
    .eq("tenant_id", quietTenantId)
    .eq("message_key", `forward:${row.provider_message_id}`);
  assert.equal(outbox.error, null, String(outbox.error));
  assert.equal(outbox.data.length, 0, "no row reads as sent");
});

test("the same message sends once, because the mail id is the retry key", async () => {
  const row = await forwardedRow(tenantId, `mail-forward-${stamp}-retry`);
  const provider = createTestProvider({ ok: true, providerMessageId: "once" });

  const first = await deliverForward(service, { tenantId, row }, { provider });
  const second = await deliverForward(service, { tenantId, row }, { provider });

  assert.equal(first.ok, true);
  assert.equal(second.ok && second.duplicate, true);
  assert.equal(provider.calls.length, 1);
});
