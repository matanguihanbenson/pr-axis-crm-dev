import { afterAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * SEC-107. The owner gets one digest of the open health events, including the
 * policy refusals the guard counts, and the route refuses a missing key. The
 * digest carries no secret and no request body.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.log("SKIP health digest gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.HEALTH_ALERT_KEY = "health-key-for-test";
process.env.HEALTH_ALERT_EMAIL = "owner@example.test";

mock.module("server-only", () => ({}));

const sent = [];
mock.module("@/lib/email/resend", () => ({
  sendPlatformEmail: async (to, subject, body) => {
    sent.push({ to, subject, body });
    return { ok: true };
  },
}));

const { buildHealthDigest } = await import("@/lib/health/digest");
const { POST } = await import("@/app/api/cron/health-digest/route");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const marker = `digest-qa-${Date.now()}`;
const created = [];

afterAll(async () => {
  if (created.length > 0) {
    await service.from("health_events").delete().in("id", created);
  }
});

test("the digest names every open event and carries no secret or body", () => {
  const digest = buildHealthDigest([
    {
      code: "CRM_UNAUTHORIZED",
      module: "automation",
      severity: "warning",
      message: "A refusal was counted.",
      occurrences: 4,
      last_seen_at: "2026-12-11T10:00:00.000Z",
    },
    {
      code: "CRM_EMAIL_SEND_FAILED",
      module: null,
      severity: "warning",
      message: "A send failed.",
      occurrences: 2,
      last_seen_at: "2026-12-11T10:01:00.000Z",
    },
  ]);

  assert.ok(digest);
  assert.match(digest.subject, /2 open event/);
  assert.match(digest.subject, /6 occurrence/);
  assert.match(digest.body, /CRM_UNAUTHORIZED/);
  assert.match(digest.body, /CRM_EMAIL_SEND_FAILED/);
  assert.doesNotMatch(digest.body, /x-n8n-key|authorization|password/i);
  assert.equal(buildHealthDigest([]), null);
});

test("the route refuses a missing or wrong key and sends nothing", async () => {
  sent.length = 0;
  const missing = await POST(
    new Request("http://localhost/api/cron/health-digest", { method: "POST" }),
  );
  assert.equal(missing.status, 401);

  const wrong = await POST(
    new Request("http://localhost/api/cron/health-digest", {
      method: "POST",
      headers: { "x-health-key": "wrong" },
    }),
  );
  assert.equal(wrong.status, 401);
  assert.equal(sent.length, 0);
});

test("the route mails one digest that counts a policy refusal", async () => {
  sent.length = 0;
  const { data, error } = await service
    .from("health_events")
    .insert({
      tenant_id: null,
      code: "CRM_UNAUTHORIZED",
      module: null,
      severity: "warning",
      message: marker,
      detail: { stage: "request-guard", route: "/api/n8n/log", reason: "unauthorized" },
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  created.push(data.id);

  const response = await POST(
    new Request("http://localhost/api/cron/health-digest", {
      method: "POST",
      headers: { "x-health-key": "health-key-for-test" },
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "owner@example.test");
  assert.match(sent[0].body, /CRM_UNAUTHORIZED/);
  assert.match(sent[0].body, /policy|refusal|request-guard|health/i);
});
