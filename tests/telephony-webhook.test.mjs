import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

/**
 * Fix 02 gates. Runs the route in-process against the dev database. The n8n
 * address is redirected to a local stub server for this process, so a genuine
 * signed call proves the trigger POST reaches n8n and never sends an SMS.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");

if (!url || !serviceKey || !appUrl || !process.env.CREDENTIALS_ENCRYPTION_KEY) {
  console.log("SKIP telephony webhook gates: dev Supabase, encryption key or app URL is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const stubRequests = [];
/** Calls from these numbers fail at n8n, so a retry gate can test recovery. */
const stubFailures = new Set();
/** n8n holds these calls open, so a race gate can overlap two posts of one call. */
const stubSlow = new Set();
const stubServer = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const body = await request.json().catch(() => null);
    stubRequests.push({ path: new URL(request.url).pathname, body });
    if (stubFailures.has(body?.lead?.phone)) {
      return new Response("n8n unavailable", { status: 500 });
    }
    if (stubSlow.has(body?.lead?.phone)) {
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    return Response.json({ ok: true });
  },
});
const stubBase = `http://127.0.0.1:${stubServer.port}`;

const actualSettings = await import("@/lib/db/systemSettings");

// Redirecting the resolver itself, rather than the config helper, guarantees
// that no saved or environment n8n address can receive a test call. Every
// other settings read goes to the real module.
mock.module("@/lib/db/systemSettings", () => ({
  ...actualSettings,
  resolveSetting: (key, envName) =>
    key === "n8n_base_url"
      ? Promise.resolve({ value: stubBase, saved: null, source: "environment" })
      : actualSettings.resolveSetting(key, envName),
}));

const { encryptCredential } = await import("@/lib/utils/crypto");
const { POST } = await import("@/app/api/webhooks/telephony/route");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false },
});

const stamp = Date.now();
const startedAt = new Date().toISOString();
const signatureUrl = `${appUrl}/api/webhooks/telephony`;
const created = [];
let noCredential;
let malformedCredential;
let unreadableCredential;
let moduleOff;
let plivoDelivery;
let twilioDelivery;

const CREDENTIALS = {
  plivo: { id: "MA_QA", token: `plivo-token-${stamp}` },
  twilio: { id: "AC_QA", token: `twilio-token-${stamp}` },
};

function signedBody(params) {
  let value = signatureUrl;
  for (const name of Object.keys(params).sort()) value += name + params[name];
  return value;
}

function twilioSignature(params) {
  return createHmac("sha1", CREDENTIALS.twilio.token)
    .update(signedBody(params))
    .digest("base64");
}

function plivoSignature(params, nonce) {
  return createHmac("sha256", CREDENTIALS.plivo.token)
    .update(signedBody(params) + nonce)
    .digest("base64");
}

async function insertTenant(role, provider) {
  const slug = `telephony-qa-${stamp}-${role}`;
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Telephony QA ${role}`,
      slug,
      status: "active",
      plan: "crm_system",
      provider,
      phone_number: `+1555${String(stamp).slice(-7)}${role.length}`,
      a2p_status: "not_required",
    })
    .select("id, provider")
    .single();
  assert.equal(error, null, String(error));
  created.push(data.id);
  return { id: data.id, slug, provider };
}

async function setModule(tenantId, enabled) {
  const { error } = await service
    .from("tenant_modules")
    .upsert({ tenant_id: tenantId, module_id: "missed_call", enabled }, { onConflict: "tenant_id,module_id" });
  assert.equal(error, null, String(error));
}

async function setCredential(tenantId, provider) {
  const { error } = await service.from("tenant_credentials").insert({
    tenant_id: tenantId,
    provider,
    label: "QA",
    encrypted_value: encryptCredential(`${CREDENTIALS[provider].id}:${CREDENTIALS[provider].token}`),
  });
  assert.equal(error, null, String(error));
}

async function setRawCredential(tenantId, provider, value) {
  const { error } = await service.from("tenant_credentials").insert({
    tenant_id: tenantId,
    provider,
    label: "QA",
    encrypted_value: value,
  });
  assert.equal(error, null, String(error));
}

async function post(payload, headers = {}, json = false) {
  const request = json
    ? new Request("http://localhost:3000/api/webhooks/telephony", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(payload),
      })
    : (() => {
        const form = new FormData();
        for (const [key, value] of Object.entries(payload)) form.set(key, value);
        return new Request("http://localhost:3000/api/webhooks/telephony", {
          method: "POST",
          headers,
          body: form,
        });
      })();
  const response = await POST(request);
  return { status: response.status, body: await response.json() };
}

async function healthEvents(tenantId, code) {
  const { data, error } = await service
    .from("health_events")
    .select("code, module, tenant_id, message, detail")
    .eq("tenant_id", tenantId)
    .eq("code", code)
    .order("last_seen_at", { ascending: false });
  assert.equal(error, null, String(error));
  return data ?? [];
}

async function contactCount(tenantId, phone) {
  const { data, error } = await service
    .from("contacts")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("phone", phone);
  assert.equal(error, null, String(error));
  return (data ?? []).length;
}

beforeAll(async () => {
  noCredential = await insertTenant("nocred", "plivo");
  malformedCredential = await insertTenant("malformed", "plivo");
  unreadableCredential = await insertTenant("unreadable", "plivo");
  moduleOff = await insertTenant("off", "plivo");
  plivoDelivery = await insertTenant("plivo-live", "plivo");
  twilioDelivery = await insertTenant("twilio-live", "twilio");

  await setModule(noCredential.id, true);
  await setModule(malformedCredential.id, true);
  await setModule(unreadableCredential.id, true);
  await setModule(moduleOff.id, false);
  await setModule(plivoDelivery.id, true);
  await setModule(twilioDelivery.id, true);

  await setRawCredential(malformedCredential.id, "plivo", encryptCredential("no-separator"));
  await setRawCredential(unreadableCredential.id, "plivo", "not.encrypted.payload");
  await setCredential(moduleOff.id, "plivo");
  await setCredential(plivoDelivery.id, "plivo");
  await setCredential(twilioDelivery.id, "twilio");
});

afterAll(async () => {
  stubServer.stop(true);
  await service
    .from("system_settings")
    .delete()
    .like("key", "telephony_replay:%")
    .gte("updated_at", startedAt);
  if (created.length === 0) return;
  await service.from("contacts").delete().in("tenant_id", created);
  await service.from("tenant_modules").delete().in("tenant_id", created);
  await service.from("tenant_module_features").delete().in("tenant_id", created);
  await service.from("tenant_credentials").delete().in("tenant_id", created);
  await service.from("health_events").delete().in("tenant_id", created);
  await service
    .from("health_events")
    .delete()
    .is("tenant_id", null)
    .eq("code", "CRM_RATE_LIMITED")
    .like("detail->>identifier", `%${stamp}%`);
  await service
    .from("health_events")
    .delete()
    .is("tenant_id", null)
    .eq("code", "CRM_TENANT_NOT_FOUND")
    .gte("first_seen_at", startedAt);
  await service.from("tenants").delete().in("id", created);
});

test("forged Plivo call with no signature headers is rejected and writes nothing", async () => {
  const payload = {
    From: "+15550002001",
    To: "+15550000000",
    CallStatus: "no-answer",
    CallSid: "CA-FORGED-PLIVO",
    tenant: plivoDelivery.slug,
  };
  const response = await post(payload);
  assert.equal(response.status, 401);
  assert.equal(response.body.code, "CRM_UNAUTHORIZED");
  assert.equal(response.body.message, "The call could not be verified.");
  assert.equal(await contactCount(plivoDelivery.id, payload.From), 0);

  const [event] = await healthEvents(plivoDelivery.id, "CRM_UNAUTHORIZED");
  assert.ok(event);
  assert.equal(event.module, "missed_call");
  assert.equal(event.detail.provider, "plivo");
  assert.equal(event.detail.reason, "missing_signature");
  assert.match(event.message, /Plivo webhook carried no signature header/);
});

test("forged Plivo call with a wrong signature and correct nonce is rejected", async () => {
  const payload = {
    From: "+15550002002",
    To: "+15550000000",
    CallStatus: "no-answer",
    tenant: plivoDelivery.slug,
  };
  const response = await post(payload, {
    "X-Plivo-Signature-V3": "wrong-signature",
    "X-Plivo-Signature-V3-Nonce": "nonce-forged",
  });
  assert.equal(response.status, 401);
  assert.equal(await contactCount(plivoDelivery.id, payload.From), 0);

  const [event] = await healthEvents(plivoDelivery.id, "CRM_UNAUTHORIZED");
  assert.equal(event.detail.reason, "signature_mismatch");
  assert.match(event.message, /signature did not match this tenant's stored auth token/);
});

test("forged Twilio call with a missing and then a wrong signature is rejected", async () => {
  const payload = {
    From: "+15550002003",
    To: "+15550000000",
    CallStatus: "no-answer",
    tenant: twilioDelivery.slug,
  };
  const missing = await post(payload);
  assert.equal(missing.status, 401);
  const wrong = await post(payload, { "X-Twilio-Signature": "wrong" });
  assert.equal(wrong.status, 401);
  assert.equal(await contactCount(twilioDelivery.id, payload.From), 0);

  const [event] = await healthEvents(twilioDelivery.id, "CRM_UNAUTHORIZED");
  assert.equal(event.detail.provider, "twilio");
});

test("a genuine Plivo call for a live tenant reaches n8n as a missed-call trigger", async () => {
  stubRequests.length = 0;
  const payload = {
    From: "+15550003001",
    To: "+15550000000",
    CallStatus: "no-answer",
    CallSid: "CA-PLIVO-LIVE",
    tenant: plivoDelivery.slug,
  };
  const nonce = `nonce-live-${stamp}`;
  const response = await post(payload, {
    "X-Plivo-Signature-V3": plivoSignature(payload, nonce),
    "X-Plivo-Signature-V3-Nonce": nonce,
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.trigger.delivered, true);
  assert.equal(response.body.trigger.reason, null);
  assert.equal(await contactCount(plivoDelivery.id, payload.From), 1);

  assert.equal(stubRequests.length, 1, "the trigger must fire exactly once");
  const [hit] = stubRequests;
  assert.equal(hit.path, "/webhook/missed-call");
  assert.equal(hit.body.event, "missed-call");
  assert.equal(hit.body.lead.phone, payload.From);
  assert.equal(hit.body.lead.id, response.body.contactId);
  assert.equal(hit.body.config.provider, "plivo");
});

test("a genuine Twilio call for a live tenant reaches n8n as a missed-call trigger", async () => {
  stubRequests.length = 0;
  const payload = {
    From: "+15550003002",
    To: "+15550000000",
    CallStatus: "busy",
    CallSid: "CA-TWILIO-LIVE",
    tenant: twilioDelivery.slug,
  };
  const response = await post(payload, {
    "X-Twilio-Signature": twilioSignature(payload),
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.trigger.delivered, true);
  assert.equal(response.body.trigger.reason, null);
  assert.equal(await contactCount(twilioDelivery.id, payload.From), 1);

  assert.equal(stubRequests.length, 1, "the trigger must fire exactly once");
  const [hit] = stubRequests;
  assert.equal(hit.path, "/webhook/missed-call");
  assert.equal(hit.body.event, "missed-call");
  assert.equal(hit.body.lead.phone, payload.From);
  assert.equal(hit.body.lead.id, response.body.contactId);
  assert.equal(hit.body.config.provider, "twilio");
});

test("a replayed Plivo call is rejected after the first accepted call", async () => {
  stubRequests.length = 0;
  const payload = {
    From: "+15550003003",
    To: "+15550000000",
    CallStatus: "no-answer",
    CallSid: "CA-PLIVO-REPLAY",
    tenant: plivoDelivery.slug,
  };
  const nonce = `nonce-replay-${stamp}`;
  const headers = {
    "X-Plivo-Signature-V3": plivoSignature(payload, nonce),
    "X-Plivo-Signature-V3-Nonce": nonce,
  };

  const first = await post(payload, headers);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.trigger.delivered, true);
  assert.equal(await contactCount(plivoDelivery.id, payload.From), 1);

  const replayed = await post(payload, headers);
  assert.equal(replayed.status, 401);
  assert.equal(replayed.body.code, "CRM_UNAUTHORIZED");
  assert.equal(replayed.body.message, "The call could not be verified.");
  assert.equal(await contactCount(plivoDelivery.id, payload.From), 1);
  assert.equal(stubRequests.length, 1, "the replay must not reach n8n");

  const events = await healthEvents(plivoDelivery.id, "CRM_UNAUTHORIZED");
  const replayEvent = events.find((event) => event.detail.reason === "replay");
  assert.ok(replayEvent);
  assert.match(replayEvent.message, /already processed/);
});

test("a replayed Twilio call is rejected after the first accepted call", async () => {
  stubRequests.length = 0;
  const payload = {
    From: "+15550003004",
    To: "+15550000000",
    CallStatus: "busy",
    CallSid: "CA-TWILIO-REPLAY",
    tenant: twilioDelivery.slug,
  };
  const headers = { "X-Twilio-Signature": twilioSignature(payload) };

  const first = await post(payload, headers);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.trigger.delivered, true);
  assert.equal(await contactCount(twilioDelivery.id, payload.From), 1);

  const replayed = await post(payload, headers);
  assert.equal(replayed.status, 401);
  assert.equal(replayed.body.message, "The call could not be verified.");
  assert.equal(await contactCount(twilioDelivery.id, payload.From), 1);
  assert.equal(stubRequests.length, 1, "the replay must not reach n8n");

  const events = await healthEvents(twilioDelivery.id, "CRM_UNAUTHORIZED");
  const replayEvent = events.find((event) => event.detail.reason === "replay");
  assert.ok(replayEvent);
  assert.match(replayEvent.message, /already processed/);
});

test("a call whose automation failed is retried by the provider and sends exactly one text", async () => {
  stubRequests.length = 0;
  const phone = "+15550003005";
  const payload = {
    From: phone,
    To: "+15550000000",
    CallStatus: "no-answer",
    CallSid: "CA-PLIVO-RETRY",
    tenant: plivoDelivery.slug,
  };
  const nonce = `nonce-retry-${stamp}`;
  const headers = {
    "X-Plivo-Signature-V3": plivoSignature(payload, nonce),
    "X-Plivo-Signature-V3-Nonce": nonce,
  };

  stubFailures.add(phone);
  const failed = await post(payload, headers);
  assert.equal(failed.status, 200, JSON.stringify(failed.body));
  assert.equal(failed.body.trigger.delivered, false);
  assert.equal(await contactCount(plivoDelivery.id, phone), 1);

  // Releasing the claim must let the provider's retry finish the automation.
  stubFailures.delete(phone);
  const retried = await post(payload, headers);
  assert.equal(retried.status, 200, JSON.stringify(retried.body));
  assert.equal(retried.body.trigger.delivered, true);
  assert.equal(retried.body.trigger.reason, null);
  assert.equal(retried.body.contactId, failed.body.contactId);
  assert.equal(await contactCount(plivoDelivery.id, phone), 1);
  assert.equal(stubRequests.length, 2, "one failed attempt and one retry at n8n");

  const settled = await post(payload, headers);
  assert.equal(settled.status, 401);
  assert.equal(settled.body.message, "The call could not be verified.");
  assert.equal(await contactCount(plivoDelivery.id, phone), 1);
  assert.equal(stubRequests.length, 2, "a processed call must not reach n8n again");

  const events = await healthEvents(plivoDelivery.id, "CRM_UNAUTHORIZED");
  const replayEvent = events.find(
    (event) => event.detail.reason === "replay" && event.detail.provider === "plivo",
  );
  assert.ok(replayEvent);
  assert.match(replayEvent.message, /already processed/);
});

test("two simultaneous posts of one call run the automation once", async () => {
  stubRequests.length = 0;
  const phone = "+15550003006";
  const payload = {
    From: phone,
    To: "+15550000000",
    CallStatus: "busy",
    CallSid: "CA-PLIVO-RACE",
    tenant: plivoDelivery.slug,
  };
  const nonce = `nonce-race-${stamp}`;
  const headers = {
    "X-Plivo-Signature-V3": plivoSignature(payload, nonce),
    "X-Plivo-Signature-V3-Nonce": nonce,
  };

  stubSlow.add(phone);
  const responses = await Promise.all([post(payload, headers), post(payload, headers)]);
  stubSlow.delete(phone);

  const statuses = responses.map((response) => response.status).sort();
  assert.deepEqual(statuses, [200, 401]);
  const accepted = responses.find((response) => response.status === 200);
  assert.equal(accepted.body.trigger.delivered, true);
  assert.equal(
    responses.find((response) => response.status === 401).body.message,
    "The call could not be verified.",
  );
  assert.equal(await contactCount(plivoDelivery.id, phone), 1);
  assert.equal(stubRequests.length, 1, "one call must reach n8n once");

  const events = await healthEvents(plivoDelivery.id, "CRM_UNAUTHORIZED");
  assert.ok(events.some((event) => event.detail.reason === "duplicate"));
});

test("a second missed call from the same caller is processed as its own call", async () => {
  stubRequests.length = 0;
  const phone = "+15550003001";
  const payload = {
    From: phone,
    To: "+15550000000",
    CallStatus: "no-answer",
    CallSid: `CA-PLIVO-SECOND-${stamp}`,
    tenant: plivoDelivery.slug,
  };
  const nonce = `nonce-second-${stamp}`;
  const response = await post(payload, {
    "X-Plivo-Signature-V3": plivoSignature(payload, nonce),
    "X-Plivo-Signature-V3-Nonce": nonce,
  });

  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.trigger.delivered, true);
  assert.equal(await contactCount(plivoDelivery.id, phone), 1, "the caller keeps one contact");
  assert.equal(stubRequests.length, 1, "a new call id must not be suppressed as a duplicate");
});

test("a tenant with no stored credential is rejected and the health event names it", async () => {
  const payload = {
    From: "+15550002006",
    To: "+15550000000",
    CallStatus: "no-answer",
    tenant: noCredential.slug,
  };
  const response = await post(payload);
  assert.equal(response.status, 401);
  assert.equal(await contactCount(noCredential.id, payload.From), 0);

  const [event] = await healthEvents(noCredential.id, "CRM_CONFIG_MISSING");
  assert.ok(event);
  assert.equal(event.detail.reason, "missing_credential");
  assert.equal(event.detail.provider, "plivo");
  assert.match(event.message, /has no Plivo credential/);
  assert.doesNotMatch(event.message, /NEXT_PUBLIC_SUPABASE_URL/);
});

test("a credential without the id:token separator is rejected and the event names the format", async () => {
  const payload = {
    From: "+15550004001",
    To: "+15550000000",
    CallStatus: "no-answer",
    tenant: malformedCredential.slug,
  };
  const response = await post(payload);
  assert.equal(response.status, 401);
  assert.equal(response.body.message, "The call could not be verified.");
  assert.equal(await contactCount(malformedCredential.id, payload.From), 0);

  const [event] = await healthEvents(malformedCredential.id, "CRM_CONFIG_MISSING");
  assert.equal(event.detail.reason, "malformed_credential");
  assert.match(event.message, /not in id:token form/);
});

test("an undecryptable credential is rejected and the event names the decryption", async () => {
  const payload = {
    From: "+15550004002",
    To: "+15550000000",
    CallStatus: "no-answer",
    tenant: unreadableCredential.slug,
  };
  const response = await post(payload);
  assert.equal(response.status, 401);
  assert.equal(response.body.message, "The call could not be verified.");
  assert.equal(await contactCount(unreadableCredential.id, payload.From), 0);

  const [event] = await healthEvents(unreadableCredential.id, "CRM_CONFIG_MISSING");
  assert.equal(event.detail.reason, "credential_unreadable");
  assert.match(event.message, /could not be decrypted/);
});

test("an unknown slug and an unknown number answer like a failed signature, not 404", async () => {
  const unknownSlug = await post({
    From: "+15550002011",
    To: "+15550000000",
    CallStatus: "no-answer",
    tenant: `telephony-qa-${stamp}-missing-slug`,
  });
  const unknownNumber = await post({
    From: "+15550002012",
    To: `+1999${String(stamp).slice(-7)}`,
    CallStatus: "no-answer",
  });

  for (const response of [unknownSlug, unknownNumber]) {
    assert.equal(response.status, 401);
    assert.equal(response.body.code, "CRM_UNAUTHORIZED");
    assert.equal(response.body.message, "The call could not be verified.");
  }

  // Both lookups share one open tenant-less row, so the newest detail wins.
  const events = await service
    .from("health_events")
    .select("code, occurrences, detail")
    .is("tenant_id", null)
    .eq("code", "CRM_TENANT_NOT_FOUND")
    .like("detail->>stage", "telephony-webhook-tenant-lookup");
  assert.equal(events.error, null, String(events.error));
  assert.equal((events.data ?? []).length, 1, "the real cause is logged for the admin");
  assert.ok(events.data[0].occurrences >= 2, "both unknown lookups are counted");
});

test("the throttle rejects the 61st request for one identifier and spares another", async () => {
  // Throttling runs before the tenant lookup, so this identifier needs no tenant.
  const payload = {
    From: "+15550002007",
    To: "+15550000000",
    CallStatus: "no-answer",
    tenant: `telephony-qa-${stamp}-throttle`,
  };
  let last;
  for (let index = 0; index < 60; index += 1) {
    last = await post(payload);
    assert.notEqual(last.status, 429, `request ${index + 1} must not be throttled`);
  }
  const blocked = await post(payload);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.code, "CRM_RATE_LIMITED");

  const other = await post({ ...payload, tenant: moduleOff.slug });
  assert.notEqual(other.status, 429);
});

test("the module gate runs after verification", async () => {
  const payload = {
    From: "+15550002008",
    To: "+15550000000",
    CallStatus: "no-answer",
    tenant: moduleOff.slug,
  };
  const unsigned = await post(payload);
  assert.equal(unsigned.status, 401);

  const nonce = `nonce-off-${stamp}`;
  const signed = await post(payload, {
    "X-Plivo-Signature-V3": plivoSignature(payload, nonce),
    "X-Plivo-Signature-V3-Nonce": nonce,
  });
  assert.equal(signed.status, 200);
  assert.equal(signed.body.ignored, true);
  assert.equal(signed.body.reason, "missed_call is off for this tenant.");
  assert.equal(await contactCount(moduleOff.id, payload.From), 0);
});

test("a signed answered call is still ignored without a contact", async () => {
  const payload = {
    From: "+15550002009",
    To: "+15550000000",
    CallStatus: "completed",
    Direction: "inbound",
    tenant: plivoDelivery.slug,
  };
  const nonce = `nonce-answered-${stamp}`;
  const response = await post(payload, {
    "X-Plivo-Signature-V3": plivoSignature(payload, nonce),
    "X-Plivo-Signature-V3-Nonce": nonce,
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.ignored, true);
  assert.equal(response.body.reason, "Not an unanswered inbound call.");
  assert.equal(await contactCount(plivoDelivery.id, payload.From), 0);
});

test("a JSON body is rejected because there are no form fields to verify", async () => {
  const payload = {
    From: "+15550002010",
    To: "+15550000000",
    CallStatus: "no-answer",
    tenant: plivoDelivery.slug,
  };
  const response = await post(payload, {}, true);
  assert.equal(response.status, 401);
  assert.equal(await contactCount(plivoDelivery.id, payload.From), 0);

  const events = await healthEvents(plivoDelivery.id, "CRM_UNAUTHORIZED");
  const jsonEvent = events.find((event) => event.detail.reason === "json_body");
  assert.ok(jsonEvent);
  assert.match(jsonEvent.message, /arrived as JSON/);
});
