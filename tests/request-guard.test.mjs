import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { guardRequest } from "@/lib/http/request-guard";

mock.module("server-only", () => ({}));

/**
 * The mail security helper. One test per rule: the size cap, the keyed rate
 * limit, the constant time secret, and the time limit on the body read. Each
 * refusal must also reach the counted refusal callback.
 */

const encoder = new TextEncoder();

function refusing() {
  const seen = [];
  return { seen, onRefuse: (refusal) => seen.push(refusal) };
}

function jsonRequest(body, headers = {}) {
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("a body over the size cap is refused before parsing, and counted", async () => {
  const counter = refusing();
  const guarded = await guardRequest(jsonRequest({ text: "a".repeat(5000) }), {
    maxBytes: 1024,
    timeoutMs: 1000,
    onRefuse: counter.onRefuse,
  });

  assert.equal(guarded.ok, false);
  assert.equal(guarded.refusal.reason, "too_large");
  assert.equal(guarded.refusal.status, 413);
  assert.equal(guarded.refusal.code, "CRM_PAYLOAD_TOO_LARGE");
  assert.equal(counter.seen.length, 1);
  assert.equal(counter.seen[0].reason, "too_large");
});

test("a streamed body over the cap is refused without a content-length header", async () => {
  const counter = refusing();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode("a".repeat(1500)));
      controller.enqueue(encoder.encode("b".repeat(1500)));
      controller.close();
    },
  });
  const request = new Request("http://localhost/api/test", {
    method: "POST",
    body: stream,
    duplex: "half",
  });

  const guarded = await guardRequest(request, {
    maxBytes: 1024,
    timeoutMs: 1000,
    onRefuse: counter.onRefuse,
  });

  assert.equal(guarded.ok, false);
  assert.equal(guarded.refusal.reason, "too_large");
  assert.equal(counter.seen.length, 1);
});

test("the keyed limit refuses the request over the budget, and counts it", async () => {
  const counter = refusing();
  const options = {
    maxBytes: 1024,
    timeoutMs: 1000,
    limit: { key: `guard-limit-${Date.now()}`, limit: 2, windowMs: 60_000 },
    onRefuse: counter.onRefuse,
  };

  const first = await guardRequest(jsonRequest({ step: 1 }), options);
  const second = await guardRequest(jsonRequest({ step: 2 }), options);
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);

  const third = await guardRequest(jsonRequest({ step: 3 }), options);
  assert.equal(third.ok, false);
  assert.equal(third.refusal.reason, "rate_limited");
  assert.equal(third.refusal.status, 429);
  assert.equal(third.refusal.retryAfterSeconds, 60);
  assert.equal(counter.seen.length, 1);
  assert.equal(counter.seen[0].code, "CRM_RATE_LIMITED");
});

test("a wrong secret is refused in constant time and counted", async () => {
  const counter = refusing();
  const guarded = await guardRequest(
    jsonRequest({ hello: "world" }, { "x-hook-secret": "not-the-right-value" }),
    {
      maxBytes: 1024,
      timeoutMs: 1000,
      secret: { header: "x-hook-secret", expected: "the-right-value" },
      onRefuse: counter.onRefuse,
    },
  );

  assert.equal(guarded.ok, false);
  assert.equal(guarded.refusal.reason, "unauthorized");
  assert.equal(guarded.refusal.status, 401);
  assert.equal(guarded.refusal.code, "CRM_UNAUTHORIZED");
  assert.equal(counter.seen.length, 1);

  const missing = await guardRequest(jsonRequest({ hello: "world" }), {
    maxBytes: 1024,
    timeoutMs: 1000,
    secret: { header: "x-hook-secret", expected: "the-right-value" },
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.refusal.reason, "unauthorized");
});

test("a missing expected secret fails closed, never open", async () => {
  const counter = refusing();
  const guarded = await guardRequest(jsonRequest({ hello: "world" }), {
    maxBytes: 1024,
    timeoutMs: 1000,
    secret: { header: "x-hook-secret", expected: null },
    onRefuse: counter.onRefuse,
  });

  assert.equal(guarded.ok, false);
  assert.equal(guarded.refusal.status, 401);
  assert.equal(counter.seen.length, 1);
});

test("a slow body is stopped at the time limit, and counted", async () => {
  const counter = refusing();
  const stream = new ReadableStream({
    start(controller) {
      setTimeout(() => {
        controller.enqueue(encoder.encode('{"late":true}'));
        controller.close();
      }, 500);
    },
  });
  const request = new Request("http://localhost/api/test", {
    method: "POST",
    body: stream,
    duplex: "half",
  });

  const started = Date.now();
  const guarded = await guardRequest(request, {
    maxBytes: 1024,
    timeoutMs: 50,
    onRefuse: counter.onRefuse,
  });
  const elapsed = Date.now() - started;

  assert.equal(guarded.ok, false);
  assert.equal(guarded.refusal.reason, "timeout");
  assert.equal(guarded.refusal.status, 408);
  assert.equal(guarded.refusal.code, "CRM_REQUEST_TIMEOUT");
  assert.ok(elapsed < 400, `the read must stop at the limit, took ${elapsed}ms`);
  assert.equal(counter.seen.length, 1);
});

test("a request inside every rule passes with its text and parsed JSON", async () => {
  const counter = refusing();
  const guarded = await guardRequest(
    jsonRequest({ run_id: "run-1" }, { "x-hook-secret": "the-right-value" }),
    {
      maxBytes: 1024,
      timeoutMs: 1000,
      secret: { header: "x-hook-secret", expected: "the-right-value" },
      onRefuse: counter.onRefuse,
    },
  );

  assert.equal(guarded.ok, true);
  assert.deepEqual(guarded.json, { run_id: "run-1" });
  assert.equal(counter.seen.length, 0);
});

test("every wired route uses the one helper and keeps no hand-rolled limit", () => {
  const routes = [
    "app/api/n8n/trigger/route.ts",
    "app/api/n8n/log/route.ts",
    "app/api/admin/resend/test/route.ts",
    "app/api/admin/n8n/test/route.ts",
    "app/api/admin/n8n/test-key/route.ts",
    "app/api/booking/queue/route.ts",
    "app/api/admin/provider-apps/test/route.ts",
    "app/api/oauth/whatsapp/start/route.ts",
    "app/api/oauth/whatsapp/exchange/route.ts",
    "app/api/oauth/[provider]/manual/route.ts",
    "app/api/webhooks/telephony/route.ts",
    "app/api/cron/health-digest/route.ts",
  ];

  for (const path of routes) {
    const source = readFileSync(path, "utf8");
    assert.match(source, /guardRequest\(/, `${path} must use the shared guard`);
    assert.doesNotMatch(source, /createRateLimiter/, `${path} must not keep its own limiter`);
    assert.doesNotMatch(source, /request\.json\(\)/, `${path} must read the body through the guard`);
    assert.doesNotMatch(source, /request\.formData\(\)/, `${path} must read the body through the guard`);
    assert.doesNotMatch(source, /limit:\s*\{/, `${path} must leave its budget to the proxy precheck`);
  }

  assert.equal(existsSync("lib/n8n/auth.ts"), false, "the second key compare is removed");
});

test("the arrival precheck refuses a missing declared size, a chunked body and an over-cap body", async () => {
  const { precheckGuardedRoute } = await import("@/lib/http/route-guard");
  const seen = [];
  const record = async (scope, key, limit, windowSeconds) => {
    seen.push({ scope, key, limit, windowSeconds });
    return { ok: true, data: { allowed: true, count: 1 } };
  };

  const missing = await precheckGuardedRoute(
    new Headers({ "content-type": "application/json" }),
    "POST",
    "/api/n8n/log",
    record,
  );
  assert.equal(missing.ok, false);
  assert.equal(missing.refusal.reason, "length_required");
  assert.equal(missing.refusal.status, 411);

  const chunked = await precheckGuardedRoute(
    new Headers({ "transfer-encoding": "chunked" }),
    "POST",
    "/api/n8n/log",
    record,
  );
  assert.equal(chunked.ok, false);
  assert.equal(chunked.refusal.reason, "length_required");

  const tooLarge = await precheckGuardedRoute(
    new Headers({ "content-length": String(65 * 1024) }),
    "POST",
    "/api/n8n/log",
    record,
  );
  assert.equal(tooLarge.ok, false);
  assert.equal(tooLarge.refusal.reason, "too_large");
  assert.equal(tooLarge.refusal.code, "CRM_PAYLOAD_TOO_LARGE");
  assert.equal(seen.length, 0, "a refused arrival spends no budget");

  const good = await precheckGuardedRoute(
    new Headers({ "content-length": "120" }),
    "POST",
    "/api/n8n/log",
    record,
  );
  assert.equal(good.ok, true);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].scope, "n8n-log");
});

test("a spoofed forwarded header cannot buy a fresh budget", async () => {
  const { precheckGuardedRoute } = await import("@/lib/http/route-guard");
  const keys = [];
  const record = async (_scope, key) => {
    keys.push(key);
    return { ok: true, data: { allowed: true, count: keys.length } };
  };

  for (const value of ["203.0.113.1", "203.0.113.2", "203.0.113.3"]) {
    await precheckGuardedRoute(
      new Headers({ "content-length": "10", "x-vercel-forwarded-for": value }),
      "POST",
      "/api/n8n/log",
      record,
    );
  }

  assert.deepEqual(keys, ["unknown", "unknown", "unknown"], "one shared key without a trusted host marker");
});

test("a spent durable budget answers 429 and a store failure refuses closed", async () => {
  const { precheckGuardedRoute } = await import("@/lib/http/route-guard");
  const headers = new Headers({ "content-length": "10" });

  const limited = await precheckGuardedRoute(headers, "POST", "/api/n8n/log", async () => ({
    ok: true,
    data: { allowed: false, count: 120 },
  }));
  assert.equal(limited.ok, false);
  assert.equal(limited.refusal.reason, "rate_limited");
  assert.equal(limited.refusal.status, 429);

  const failed = await precheckGuardedRoute(headers, "POST", "/api/n8n/log", async () => ({
    ok: false,
    error: { code: "CRM_CONFIG_MISSING" },
  }));
  assert.equal(failed.ok, false);
  assert.equal(failed.refusal.reason, "store_failed");
  assert.equal(failed.refusal.status, 503);
});
