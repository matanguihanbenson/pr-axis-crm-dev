import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveClientIp } from "@/lib/auth/client-ip";

test("a missing trusted address is one known key, not a fresh one", () => {
  for (const headers of [
    new Headers(),
    new Headers({ "x-forwarded-for": "203.0.113.9" }),
    new Headers({ "x-vercel-forwarded-for": "203.0.113.9" }),
    new Headers({
      "x-forwarded-for": "203.0.113.9",
      "x-vercel-forwarded-for": "203.0.113.10",
    }),
  ]) {
    assert.equal(resolveClientIp(headers), "unknown");
  }
});

test("a trusted address wins over every forwarded header the visitor types", () => {
  const first = resolveClientIp(
    new Headers({
      "x-real-ip": "203.0.113.005",
      "x-forwarded-for": "198.51.100.1",
      "x-vercel-forwarded-for": "198.51.100.2",
    }),
  );
  const second = resolveClientIp(
    new Headers({
      "x-real-ip": "203.0.113.5",
      "x-forwarded-for": "198.51.100.3",
      "x-vercel-forwarded-for": "198.51.100.4",
    }),
  );
  assert.equal(first, "203.0.113.5");
  assert.equal(second, first, "changing a typed header does not change the key");

  const vercel = resolveClientIp(
    new Headers({
      "x-vercel-id": "iad1::abc",
      "x-vercel-forwarded-for": "203.0.113.6",
      "x-forwarded-for": "198.51.100.5",
    }),
  );
  assert.equal(vercel, "203.0.113.6");
});

test("the action resolver has no visitor-typed header fallback", () => {
  const source = readFileSync("lib/auth/client-ip.ts", "utf8");
  assert.match(source, /return resolveTrustedAddress\(headers\)/);
  assert.doesNotMatch(source, /x-forwarded-for|x-vercel-forwarded-for/);
});
