import { afterAll, afterEach, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * SEC-007. Every response carries a Content Security Policy with a fresh nonce,
 * and script-src no longer allows 'unsafe-inline'.
 */

mock.module("server-only", () => ({}));

const { buildContentSecurityPolicy } = await import("@/lib/security/csp");
const { NextRequest } = await import("next/server");
const { proxy } = await import("@/proxy");

const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const savedKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

beforeAll(() => {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.NODE_ENV = "production";
});

afterAll(() => {
  if (savedUrl) process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl;
  if (savedKey) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = savedKey;
});

afterEach(() => {
  process.env.NODE_ENV = "production";
});

function directive(policy, name) {
  return policy.split("; ").find((entry) => entry.startsWith(`${name} `)) ?? "";
}

test("script-src uses a nonce and never allows inline scripts", () => {
  const policy = buildContentSecurityPolicy({
    nonce: "abc123",
    isDevelopment: false,
    supabaseOrigin: "https://example.supabase.co",
  });

  const scriptSrc = directive(policy, "script-src");
  assert.match(scriptSrc, /'nonce-abc123'/);
  assert.doesNotMatch(scriptSrc, /'unsafe-inline'/);
  assert.doesNotMatch(policy, /'unsafe-eval'/, "eval is dev only");
  assert.match(directive(policy, "style-src"), /'unsafe-inline'/, "the style exception stays");
});

test("the dev policy keeps eval because React's dev build needs it", () => {
  const policy = buildContentSecurityPolicy({
    nonce: "dev-nonce",
    isDevelopment: true,
    supabaseOrigin: "https://*.supabase.co",
  });
  assert.match(directive(policy, "script-src"), /'unsafe-eval'/);
});

test("a request through the proxy is answered with a nonce policy", async () => {
  const response = await proxy(new NextRequest("http://localhost/dashboard"));
  const policy = response.headers.get("content-security-policy");

  assert.ok(policy, "the response carries a policy");
  assert.match(directive(policy, "script-src"), /'nonce-[^']+'/);
  assert.doesNotMatch(directive(policy, "script-src"), /'unsafe-inline'/);
});

test("the static header config no longer sets a policy", () => {
  const config = readFileSync("next.config.ts", "utf8");
  assert.doesNotMatch(config, /Content-Security-Policy/);
  assert.doesNotMatch(config, /'unsafe-inline' https:\/\/challenges\.cloudflare\.com/);
});
