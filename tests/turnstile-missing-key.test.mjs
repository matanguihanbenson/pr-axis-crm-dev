import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * SEC-104. A missing Turnstile key pair is a refusal, not a skipped CAPTCHA.
 * The missing pair is reported once per process, as one health event.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP turnstile missing key gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "production";
delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
delete process.env.TURNSTILE_SECRET_KEY;

mock.module("server-only", () => ({}));

mock.module("@/lib/db/systemSettings", () => ({
  resolveSetting: async () => ({ value: null, saved: null, source: "none" }),
  resolveSecretSetting: async () => ({ value: null, saved: null, source: "none" }),
  resolveSettings: async (entries) =>
    entries.map(() => ({ value: null, saved: null, source: "none" })),
  secretLastFour: () => null,
}));

let authCalls = 0;

mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => ({
    auth: {
      signInWithPassword: async () => {
        authCalls += 1;
        return { data: { user: null, session: null }, error: new Error("should not be called") };
      },
    },
  }),
}));

mock.module("@/lib/auth/login-attempts", () => ({
  CAPTCHA_AFTER_FAILURES: 3,
  readLoginAttemptState: async () => ({
    ok: true,
    data: { emailCount: 3, ipCount: 3, lockout: null },
  }),
  readSignInAttemptState: async () => ({
    ok: true,
    data: { emailCount: 3, lockout: null },
  }),
  recordLoginAttempt: async () => ({ ok: true, data: { emailCount: 4, ipCount: 4 } }),
  clearFailedLoginAttempts: async () => ({ ok: true, data: null }),
}));

mock.module("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => {
    const headers = new Headers();
    headers.set("x-vercel-forwarded-for", "198.18.40.1");
    return headers;
  },
}));

const {
  getTurnstileConfig,
  reportTurnstileConfiguration,
  verifyTurnstile,
} = await import("@/lib/auth/turnstile");
const { signInAction } = await import("@/lib/auth/actions");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });

beforeAll(async () => {
  await db`delete from public.health_events
    where code = 'CRM_CONFIG_MISSING' and detail->>'scope' = 'turnstile'`;
});

afterAll(async () => {
  await db`delete from public.health_events
    where code = 'CRM_CONFIG_MISSING' and detail->>'scope' = 'turnstile'`;
  await db.close();
});

test("a missing pair resolves to no key in production", async () => {
  const config = await getTurnstileConfig();
  assert.equal(config.siteKey, null);
  assert.equal(config.secretKey, null);
});

test("a missing pair reports once per process", async () => {
  const logs = [];
  const original = console.error;
  console.error = (...args) => logs.push(args.map(String).join(" "));
  try {
    await reportTurnstileConfiguration();
    await reportTurnstileConfiguration();
  } finally {
    console.error = original;
  }

  assert.equal(logs.filter((line) => line.includes("CRM_CONFIG_MISSING")).length, 1);

  const rows = await service
    .from("health_events")
    .select("id, detail")
    .eq("code", "CRM_CONFIG_MISSING")
    .eq("detail->>scope", "turnstile");
  assert.equal(rows.error, null, String(rows.error));
  assert.equal(rows.data?.length, 1, "one health event, not one per attempt");
  assert.deepEqual(rows.data?.[0].detail.missing, [
    "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
    "TURNSTILE_SECRET_KEY",
  ]);
});

test("a missing pair refuses the verification", async () => {
  assert.equal(await verifyTurnstile("any-token", "198.18.40.1"), false);
});

test("a sign-in that needs the CAPTCHA is refused before Auth is called", async () => {
  const data = new FormData();
  data.set("email", "turnstile-missing@example.com");
  data.set("password", "wrong");
  authCalls = 0;

  const result = await signInAction({ error: null, notice: null, captchaRequired: false }, data);

  assert.equal(authCalls, 0, "the attempt never reached Supabase Auth");
  assert.equal(result.error, "The verification could not be confirmed. Please try again.");
  assert.equal(result.captchaRequired, true);
});
