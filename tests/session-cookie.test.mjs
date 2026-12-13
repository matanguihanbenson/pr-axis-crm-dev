import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

/**
 * SEC-101. A real sign-in through the app's own server client must write a
 * cookie pair that script cannot read, that is sent over https only, and that
 * expires well inside 400 days.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP session cookie gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "production";
process.env.NEXT_PUBLIC_SUPABASE_URL = url;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const written = [];
const jar = new Map();

mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
    set: (name, value, options) => {
      written.push({ name, value, options });
      jar.set(name, value);
    },
    delete: (name) => {
      written.push({ name, value: "", options: { maxAge: 0 } });
      jar.delete(name);
    },
  }),
}));

const { SESSION_MAX_AGE_SECONDS } = await import("@/lib/auth/session-security");
const { getServerSupabase } = await import("@/lib/supabase/server");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const email = `session-cookie-${stamp}@example.com`;
const password = `Cookie-${stamp}`;
let userId;

beforeAll(async () => {
  const created = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  userId = created.data.user.id;
});

afterAll(async () => {
  if (userId) await service.auth.admin.deleteUser(userId);
});

test("a good sign-in cookie is httpOnly, secure and expires inside 12 hours", async () => {
  const client = await getServerSupabase();
  assert.ok(client);

  const { error } = await client.auth.signInWithPassword({ email, password });
  assert.equal(error, null, String(error));

  const sessionCookies = written.filter((cookie) => cookie.name.startsWith("sb-"));
  assert.ok(sessionCookies.length > 0, "the sign-in must write a session cookie");

  for (const cookie of sessionCookies) {
    assert.equal(cookie.options?.httpOnly, true, `${cookie.name} must be httpOnly`);
    assert.equal(cookie.options?.secure, true, `${cookie.name} must be secure`);
    assert.equal(cookie.options?.sameSite, "lax");
    assert.equal(cookie.options?.path, "/");
    assert.equal(cookie.options?.maxAge, SESSION_MAX_AGE_SECONDS);
    assert.equal(cookie.options?.maxAge, 12 * 60 * 60);
    assert.ok(
      cookie.options?.maxAge < 400 * 24 * 60 * 60,
      "the life must be far shorter than the 400 day default",
    );
  }
});

test("the server client and the proxy both use the shared cookie options", () => {
  for (const path of ["lib/supabase/server.ts", "proxy.ts"]) {
    const source = readFileSync(path, "utf8");
    assert.match(
      source,
      /cookieOptions: sessionCookieOptions\(\)/,
      `${path} must pass the shared cookie options`,
    );
    assert.match(
      source,
      /maxAge === 0 \? 0 : SESSION_MAX_AGE_SECONDS/,
      `${path} must clamp its own cookie life on every write`,
    );
  }
});
