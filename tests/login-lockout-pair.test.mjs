import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * SEC-103. The sign-in lock is counted on the email and the address together.
 * One address cannot lock a member out, one address cannot walk many emails,
 * the wait is stated plainly, and a good sign-in after the cooldown works.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP sign-in lockout gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";

mock.module("server-only", () => ({}));

let authCalls = 0;
let authBehavior = "fail";
let currentIp = "203.0.113.201";
let currentForwarded = "";
let currentVercelForwarded = "";
const redirects = [];

class RedirectSignal extends Error {
  constructor(path) {
    super(path);
    this.path = path;
  }
}

mock.module("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => {
    const headers = new Headers();
    if (currentIp) headers.set("x-real-ip", currentIp);
    if (currentForwarded) headers.set("x-forwarded-for", currentForwarded);
    if (currentVercelForwarded) headers.set("x-vercel-forwarded-for", currentVercelForwarded);
    return headers;
  },
}));

mock.module("next/navigation", () => ({
  redirect: (path) => {
    redirects.push(path);
    throw new RedirectSignal(path);
  },
}));

mock.module("@/lib/auth/turnstile", () => ({
  verifyTurnstile: async () => true,
  getTurnstileConfig: async () => ({ siteKey: "test", secretKey: "test" }),
}));

mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => ({
    auth: {
      signInWithPassword: async () => {
        authCalls += 1;
        if (authBehavior === "succeed") {
          return { data: { user: { id: "test-double" }, session: {} }, error: null };
        }
        return { data: { user: null, session: null }, error: new Error("Invalid login credentials") };
      },
    },
  }),
}));

const { signInAction } = await import("@/lib/auth/actions");
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const LOCKOUT = "Too many sign-in attempts. Try again in 15 minutes.";
const GENERIC = "Email or password is incorrect.";
const INITIAL = { error: null, notice: null, captchaRequired: false };

function form(email) {
  const data = new FormData();
  data.set("email", email);
  data.set("password", "wrong");
  data.set("cf-turnstile-response", "XXXX.DUMMY.TOKEN.XXXX");
  return data;
}

async function attempt(email, ip, password = "wrong") {
  currentIp = ip;
  currentForwarded = "";
  currentVercelForwarded = "";
  const data = form(email);
  data.set("password", password);
  return signInAction(INITIAL, data);
}

async function asyncAttemptOk(email, ip, password) {
  redirects.length = 0;
  try {
    await attempt(email, ip, password);
  } catch (cause) {
    if (cause instanceof RedirectSignal) {
      assert.equal(cause.path, "/dashboard");
      return;
    }
    throw cause;
  }
  assert.fail("the good sign-in must redirect");
}

async function cleanFixtures() {
  await db`delete from public.login_attempts
    where email like 'lockout-pair-%'
       or ip like '203.0.113.20%'`;
  await db`delete from public.request_attempts
    where scope = 'public-login'
      and (key like '203.0.113.20%' or key = 'unknown')`;
  await db`delete from public.health_events
    where code = 'CRM_LOGIN_LOCKED_OUT' and detail->>'ip' like '203.0.113.20%'`;
}

beforeAll(async () => {
  for (const file of [
    "supabase/migrations/20261130000000_login_attempts.sql",
    "supabase/migrations/20261130000001_login_attempts_atomic.sql",
    "supabase/migrations/20261210000900_login_lockout_pair.sql",
  ]) {
    const migration = readFileSync(file, "utf8");
    await db.unsafe(migration);
    await db.unsafe(migration);
  }
  await cleanFixtures();
});

afterAll(async () => {
  await cleanFixtures();
  await db.close();
});

test("five failures for one email on one address lock that pair and state the wait", async () => {
  const email = `lockout-pair-${stamp}-one@example.com`;
  const ip = "203.0.113.201";
  authBehavior = "fail";
  authCalls = 0;

  for (let index = 0; index < 5; index += 1) {
    assert.equal((await attempt(email, ip)).error, GENERIC);
  }
  assert.equal(authCalls, 5);

  const locked = await attempt(email, ip);
  assert.equal(locked.error, LOCKOUT);
  assert.match(locked.error, /15 minutes/, "the sign-in screen says how long to wait");
  assert.equal(authCalls, 5, "a locked attempt must not reach Auth");
});

test("the same email from another address is not locked by the attack", async () => {
  const email = `lockout-pair-${stamp}-one@example.com`;
  const ip = "203.0.113.202";
  authBehavior = "fail";
  authCalls = 0;

  const result = await attempt(email, ip);
  assert.equal(result.error, GENERIC, "another address still reaches the password check");
  assert.equal(authCalls, 1);
});

test("a visitor who invents both forwarded headers keeps one shared allowance", async () => {
  const email = `lockout-pair-${stamp}-spoof@example.com`;
  authBehavior = "fail";
  authCalls = 0;
  currentIp = "";

  for (let index = 0; index < 5; index += 1) {
    currentForwarded = `198.51.100.${index + 1}`;
    currentVercelForwarded = `198.51.100.${index + 11}`;
    const result = await signInAction(INITIAL, form(email));
    assert.equal(result.error, GENERIC);
  }

  currentForwarded = "198.51.100.90";
  currentVercelForwarded = "198.51.100.91";
  const locked = await signInAction(INITIAL, form(email));
  assert.equal(locked.error, LOCKOUT, "a new made-up header does not unlock the pair");
  assert.equal(authCalls, 5, "a locked attempt must not reach Auth");

  const rows = await db`select ip from public.login_attempts where email = ${email}`;
  assert.ok(rows.length > 0);
  assert.equal(
    rows.every((row) => row.ip === "unknown"),
    true,
    "every invented header shares the known unknown key",
  );
});

test("one address cannot walk many emails", async () => {
  const ip = "203.0.113.201";
  authBehavior = "fail";

  for (let index = 0; index < 15; index += 1) {
    const email = `lockout-pair-${stamp}-walk-${index}@example.com`;
    assert.equal((await attempt(email, ip)).error, GENERIC);
  }

  authCalls = 0;
  const locked = await attempt(`lockout-pair-${stamp}-walk-fresh@example.com`, ip);
  assert.equal(locked.error, LOCKOUT);
  assert.equal(authCalls, 0, "the address lock stops the attempt before Auth");

  const unknown = await attempt(`lockout-pair-${stamp}-no-such-user@example.com`, "203.0.113.209");
  assert.equal(unknown.error, GENERIC, "the wait is not used to say an email exists");
});

test("a good sign-in after the cooldown works and resets the count", async () => {
  const email = `lockout-pair-${stamp}-one@example.com`;
  const ip = "203.0.113.201";

  await db`update public.login_attempts
    set attempted_at = now() - interval '16 minutes'
    where ip like '203.0.113.20%'`;

  authBehavior = "succeed";
  authCalls = 0;
  await asyncAttemptOk(email, ip, `Good-${stamp}`);
  assert.equal(authCalls, 1);

  const rows = await db`select count(*)::int as count from public.login_attempts
    where email = ${email}`;
  assert.equal(rows[0].count, 0, "a good sign-in clears the count");
});
