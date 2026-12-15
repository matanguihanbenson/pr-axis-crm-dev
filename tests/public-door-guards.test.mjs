import { mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));

const { precheckGuardedRoute } = await import("@/lib/http/route-guard");
const { guardedRouteFor } = await import("@/lib/http/guarded-routes");
const { resolveTrustedAddress } = await import("@/lib/http/client-address");

const ADDRESS = "198.18.40.1";

function headers(values = {}) {
  return new Headers({ "x-real-ip": ADDRESS, ...values });
}

function recorder() {
  const calls = [];
  let allowed = true;
  return {
    calls,
    setAllowed(value) {
      allowed = value;
    },
    record: async (scope, key, limit, windowSeconds) => {
      calls.push({ scope, key, limit, windowSeconds });
      return {
        ok: true,
        data: { allowed, remaining: allowed ? 1 : 0, count: 1 },
      };
    },
  };
}

test("the invoice door is guarded on GET and a POST cannot skip the size check", async () => {
  const route = guardedRouteFor("/i/" + "a".repeat(48));
  assert.equal(route?.scope, "public-invoice");
  assert.equal(route.limit, 60);
  assert.equal(route.keyFromPath, undefined, "one address budget covers every invoice token");

  const fake = recorder();
  const one = await precheckGuardedRoute(
    headers(),
    "GET",
    `/i/${"a".repeat(48)}`,
    fake.record,
  );
  const two = await precheckGuardedRoute(
    headers(),
    "GET",
    `/i/${"b".repeat(48)}`,
    fake.record,
  );
  assert.equal(one.ok, true);
  assert.equal(two.ok, true);
  assert.deepEqual(
    fake.calls.map((call) => [call.scope, call.key]),
    [
      ["public-invoice", ADDRESS],
      ["public-invoice", ADDRESS],
    ],
    "rotating the invoice token does not reset the address budget",
  );

  const post = await precheckGuardedRoute(
    headers(),
    "POST",
    `/i/${"a".repeat(48)}`,
    fake.record,
  );
  assert.equal(post.ok, false);
  assert.equal(post.refusal.reason, "length_required");
});

test("the quote door is guarded on GET and POST with a declared-size cap", async () => {
  const token = "c".repeat(48);
  const fake = recorder();

  const get = await precheckGuardedRoute(headers(), "GET", `/q/${token}`, fake.record);
  assert.equal(get.ok, true);
  assert.equal(fake.calls.at(-1).scope, "public-quote");
  assert.equal(fake.calls.at(-1).key, ADDRESS);

  const post = await precheckGuardedRoute(
    headers({ "content-length": "120" }),
    "POST",
    `/q/${token}`,
    fake.record,
  );
  assert.equal(post.ok, true, "a declared small answer body passes");

  const missing = await precheckGuardedRoute(
    headers(),
    "POST",
    `/q/${token}`,
    fake.record,
  );
  assert.equal(missing.ok, false);
  assert.equal(missing.refusal.reason, "length_required");

  const chunked = await precheckGuardedRoute(
    headers({ "transfer-encoding": "chunked" }),
    "POST",
    `/q/${token}`,
    fake.record,
  );
  assert.equal(chunked.ok, false);
  assert.equal(chunked.refusal.reason, "length_required");

  const large = await precheckGuardedRoute(
    headers({ "content-length": String(4 * 1024 + 1) }),
    "POST",
    `/q/${token}`,
    fake.record,
  );
  assert.equal(large.ok, false);
  assert.equal(large.refusal.reason, "too_large");
});

test("the manage door shares one address budget and requires a declared POST body", async () => {
  const fake = recorder();
  const firstToken = "d".repeat(48);
  const secondToken = "e".repeat(48);

  const first = await precheckGuardedRoute(
    headers(),
    "GET",
    `/manage/${firstToken}`,
    fake.record,
  );
  const second = await precheckGuardedRoute(
    headers(),
    "GET",
    `/manage/${secondToken}`,
    fake.record,
  );
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.deepEqual(
    fake.calls.map((call) => [call.scope, call.key]),
    [
      ["public-manage", ADDRESS],
      ["public-manage", ADDRESS],
    ],
    "rotating the manage token does not reset the address budget",
  );

  const post = await precheckGuardedRoute(
    headers(),
    "POST",
    `/manage/${firstToken}`,
    fake.record,
  );
  assert.equal(post.ok, false);
  assert.equal(post.refusal.reason, "length_required");

  const large = await precheckGuardedRoute(
    headers({ "content-length": String(2 * 1024 + 1) }),
    "POST",
    `/manage/${firstToken}`,
    fake.record,
  );
  assert.equal(large.ok, false);
  assert.equal(large.refusal.reason, "too_large");
});

test("the booking door is guarded for page reads and every action route method", async () => {
  const fake = recorder();

  for (const path of ["/booking/acme", "/booking/other-business"]) {
    const get = await precheckGuardedRoute(headers(), "GET", path, fake.record);
    assert.equal(get.ok, true);
    assert.equal(fake.calls.at(-1).scope, "public-booking");
    assert.equal(fake.calls.at(-1).key, ADDRESS);
  }

  const post = await precheckGuardedRoute(
    headers(),
    "POST",
    "/booking/acme",
    fake.record,
  );
  assert.equal(post.ok, false);
  assert.equal(post.refusal.reason, "length_required");

  const sized = await precheckGuardedRoute(
    headers({ "content-length": "300" }),
    "POST",
    "/booking/acme",
    fake.record,
  );
  assert.equal(sized.ok, true, "a declared booking action body passes");

  const put = await precheckGuardedRoute(
    headers({ "content-length": "0" }),
    "PUT",
    "/booking/acme",
    fake.record,
  );
  assert.equal(put.ok, true);
  assert.equal(fake.calls.at(-1).scope, "public-booking");
});

test("a rate-limited public door refuses before the page or action runs", async () => {
  const fake = recorder();
  fake.setAllowed(false);
  for (const [method, path] of [
    ["GET", `/i/${"a".repeat(48)}`],
    ["GET", `/q/${"c".repeat(48)}`],
    ["GET", `/manage/${"d".repeat(48)}`],
    ["GET", "/booking/acme"],
  ]) {
    const result = await precheckGuardedRoute(headers(), method, path, fake.record);
    assert.equal(result.ok, false, `${method} ${path} must be refused`);
    assert.equal(result.refusal.reason, "rate_limited");
  }
});

test("a spoofed forwarded header does not become a trusted address key", () => {
  assert.equal(
    resolveTrustedAddress(new Headers({ "x-forwarded-for": "203.0.113.9" })),
    "unknown",
  );
  assert.equal(
    resolveTrustedAddress(
      new Headers({ "x-vercel-forwarded-for": "203.0.113.9" }),
    ),
    "unknown",
  );
  assert.equal(
    resolveTrustedAddress(
      new Headers({ "x-real-ip": "203.0.113.9" }),
    ),
    "203.0.113.9",
  );
});
