import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The sign-up gate runs before tenant creation, so a locked attempt cannot
 * produce the tenant and owner that auto-activation later needs. The counters
 * are read from and written to the real login_attempts table, under the
 * signup: key namespace.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP signup rate-limit gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";

mock.module("server-only", () => ({}));

let currentIp = "198.18.0.10";

mock.module("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => {
    const headers = new Headers();
    headers.set("x-vercel-forwarded-for", currentIp);
    return headers;
  },
}));
mock.module("next/navigation", () => ({
  redirect: (path) => {
    throw new Error(`A sign-up in this test reached redirect(${path}).`);
  },
}));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));

const { signUpAction } = await import("@/app/signup/actions");
const { readSignupAttemptState, recordSignupAttempt, SIGNUP_LOCK_MESSAGE } = await import(
  "@/lib/auth/signup-rate-limit"
);

const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const password = `PraxisTest-${stamp}`;
const INITIAL = { error: null, notice: null, fields: {} };

function form(email) {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  data.set("confirmPassword", password);
  return data;
}

async function cleanFixtures() {
  await db`delete from public.login_attempts
    where email like 'signup:%signup-%'
       or email like 'signup-%'
       or ip like 'signup:198.18.%'
       or ip like '198.18.%'`;
  await db`delete from public.health_events
    where detail->>'email' like 'signup-%'`;
  await db`delete from public.tenants
    where contact_email like 'signup-%'`;
  await db`delete from auth.users where email like 'signup-%'`;
}

beforeAll(async () => {
  const baseMigration = readFileSync(
    "supabase/migrations/20261130000000_login_attempts.sql",
    "utf8",
  );
  const atomicMigration = readFileSync(
    "supabase/migrations/20261130000001_login_attempts_atomic.sql",
    "utf8",
  );
  await db.unsafe(baseMigration);
  await db.unsafe(baseMigration);
  await db.unsafe(atomicMigration);
  await db.unsafe(atomicMigration);
  await cleanFixtures();
});

afterAll(async () => {
  await cleanFixtures();
  await db.close();
});

test("five attempts for one email lock the sixth and create no account", async () => {
  const email = `signup-limit-${stamp}@example.com`;
  const ip = "198.18.1.11";

  for (let index = 0; index < 5; index += 1) {
    const recorded = await recordSignupAttempt({ email, ip });
    assert.equal(recorded.ok, true, "each attempt is counted");
  }

  const state = await readSignupAttemptState({ email, ip });
  assert.equal(state.ok, true);
  assert.equal(state.data.lockout, "email");

  currentIp = ip;
  const result = await signUpAction(INITIAL, form(email));
  assert.equal(result.error, SIGNUP_LOCK_MESSAGE);

  const users = await db`select id from auth.users where email = ${email}`;
  assert.equal(users.length, 0, "a locked sign-up must not create an Auth user");
  const tenants = await db`select id from public.tenants where contact_email = ${email}`;
  assert.equal(tenants.length, 0, "a locked sign-up must not create a tenant");

  const rows = await db`select count(*)::int as count from public.login_attempts
    where email = ${`signup:${email}`}`;
  assert.equal(rows[0].count, 5, "the locked attempt is not counted again");

  const event = await db`select code, detail from public.health_events
    where code = 'CRM_RATE_LIMITED' and detail->>'email' = ${email}`;
  assert.equal(event.length, 1);
  assert.equal(event[0].detail.surface, "signup");
  assert.equal(event[0].detail.reason, "email");
});

test("twenty attempts from one IP lock the twenty-first across different emails", async () => {
  const ip = "198.18.2.22";

  for (let index = 0; index < 20; index += 1) {
    const recorded = await recordSignupAttempt({
      email: `signup-ip-${stamp}-${index}@example.com`,
      ip,
    });
    assert.equal(recorded.ok, true, "each attempt is counted");
  }

  const email = `signup-ip-${stamp}-fresh@example.com`;
  const state = await readSignupAttemptState({ email, ip });
  assert.equal(state.ok, true);
  assert.equal(state.data.lockout, "ip");

  currentIp = ip;
  const result = await signUpAction(INITIAL, form(email));
  assert.equal(result.error, SIGNUP_LOCK_MESSAGE);

  const users = await db`select id from auth.users where email = ${email}`;
  assert.equal(users.length, 0, "a locked sign-up must not create an Auth user");
});

test("sign-in failures do not spend a sign-up quota", async () => {
  const email = `signup-ip-${stamp}-plain@example.com`;
  const ip = "198.18.3.33";

  for (let index = 0; index < 5; index += 1) {
    await db`select * from public.record_login_attempt(${email}, ${ip})`;
  }

  const state = await readSignupAttemptState({ email, ip });
  assert.equal(state.ok, true);
  assert.equal(state.data.emailCount, 0);
  assert.equal(state.data.lockout, null);
});
