import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canonicalAddress } from "../lib/http/address.ts";

test("one IPv4 address has one key in every spelling", () => {
  const key = canonicalAddress("203.0.113.5");
  assert.equal(key, "203.0.113.5");
  for (const form of [
    " 203.0.113.5 ",
    "203.0.113.005",
    "203.0.113.5:443",
    "::ffff:203.0.113.5",
    "::ffff:203.0.113.005",
  ]) {
    assert.equal(canonicalAddress(form), key, `${form} must share the key`);
  }
  assert.notEqual(canonicalAddress("203.0.113.6"), key);
});

test("one IPv6 address has one key in either case, with or without a port or zeros", () => {
  const key = canonicalAddress("2001:db8::1");
  for (const form of [
    "2001:DB8::1",
    "2001:0db8:0:0:0:0:0:1",
    "[2001:db8::1]:443",
    "2001:db8::1%eth0",
  ]) {
    assert.equal(canonicalAddress(form), key, `${form} must share the key`);
  }
  assert.notEqual(canonicalAddress("2001:db8::2"), key);
});

test("a missing address is one key, not a fresh budget", () => {
  assert.equal(canonicalAddress(""), "unknown");
  assert.equal(canonicalAddress("   "), "unknown");
  assert.equal(canonicalAddress(null), "unknown");
});

test("the sign-in count and the route budget both read the canonical key", () => {
  const attempts = readFileSync("lib/auth/login-attempts.ts", "utf8");
  assert.match(attempts, /ip: canonicalAddress\(input\.ip\)/, "the lock counts one key");

  const clientIp = readFileSync("lib/auth/client-ip.ts", "utf8");
  assert.match(clientIp, /return resolveTrustedAddress\(headers\)/, "the action IP uses the trusted key");
  assert.doesNotMatch(
    clientIp,
    /x-forwarded-for|x-vercel-forwarded-for/,
    "the action IP reads no header a visitor can set",
  );

  const trusted = readFileSync("lib/http/client-address.ts", "utf8");
  assert.equal(
    trusted.match(/canonicalAddress\(/g)?.length >= 2,
    true,
    "the route budget is canonical for both trusted headers",
  );
});
