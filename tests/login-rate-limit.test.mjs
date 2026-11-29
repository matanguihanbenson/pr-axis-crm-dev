import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SQL } from "bun";
import { createClient } from "@supabase/supabase-js";

/**
 * Gates for fix 01. Wrong-password volume uses a test double so the IP
 * threshold can be exercised without tripping Supabase Auth's own limits. The
 * successful sign-ins and the admin read use real Supabase sessions.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

function databaseUrlFromEnv() {
  const loaded = process.env.DATABASE_URL;
  if (loaded && loaded.includes("@")) return loaded;
  try {
    const line = readFileSync(".env.local", "utf8")
      .split(/\r?\n/)
      .find((entry) => entry.startsWith("DATABASE_URL="));
    const value = line?.slice("DATABASE_URL=".length).trim();
    return value?.replace(/^(['"])(.*)\1$/, "$2");
  } catch {
    return undefined;
  }
}

const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP login rate-limit gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
mock.module("server-only", () => ({}));

const stamp = Date.now();
const testEmail = `login-limit-${stamp}@example.com`;
const adminEmail = `admin-login-limit-${stamp}@example.com`;
const password = `Pw-${stamp}`;
const LOCKOUT = "Too many sign-in attempts. Try again in 15 minutes.";
const GENERIC = "Email or password is incorrect.";

let currentForwarded = "203.0.113.10";
let authCalls = 0;
let authBehavior = "fail";
let redirects = [];

class RedirectSignal extends Error {
  constructor(path) {
    super(path);
    this.path = path;
  }
}

mock.module("next/headers", () => ({
  headers: async () => (currentForwarded ? new Headers({ "x-forwarded-for": currentForwarded }) : new Headers()),
}));
mock.module("next/navigation", () => ({
  redirect: (path) => {
    redirects.push(path);
    throw new RedirectSignal(path);
  },
}));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const auth = createClient(url, anonKey, { auth: { persistSession: false } });

mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => ({
    auth: {
      signInWithPassword: async ({ email, password: supplied }) => {
        authCalls += 1;
        if (authBehavior === "fail") {
          return { data: { user: null, session: null }, error: new Error("Invalid login credentials") };
        }
        if (authBehavior === "succeed") {
          return { data: { user: { id: "test-double" }, session: {} }, error: null };
        }
        return auth.auth.signInWithPassword({ email, password: supplied });
      },
    },
  }),
}));

const { signInAction } = await import("@/lib/auth/actions");

const authParts = databaseUrl.match(/^(postgres(?:ql)?):\/\/(.*)@([^@]+)$/);
if (!authParts) throw new Error("DATABASE_URL must be postgres://user:password@host");
const credentials = authParts[2];
const separator = credentials.indexOf(":");
const db = new SQL(
  `${authParts[1]}://${encodeURIComponent(credentials.slice(0, separator))}:${encodeURIComponent(
    credentials.slice(separator + 1),
  )}@${authParts[3]}`,
);

let userId;
let adminId;

function form(email, suppliedPassword) {
  const data = new FormData();
  data.set("email", email);
  data.set("password", suppliedPassword);
  return data;
}

async function attempt(email, suppliedPassword, ip) {
  currentForwarded = ip;
  return signInAction({ error: null, notice: null }, form(email, suppliedPassword));
}

async function attemptExpectingRedirect(email, suppliedPassword, ip) {
  currentForwarded = ip;
  redirects = [];
  try {
    await signInAction({ error: null, notice: null }, form(email, suppliedPassword));
  } catch (cause) {
    if (cause instanceof RedirectSignal) {
      assert.equal(cause.path, "/dashboard");
      return;
    }
    throw cause;
  }
  assert.fail("signInAction returned without redirecting");
}

beforeAll(async () => {
  const migration = readFileSync("supabase/migrations/20261130000000_login_attempts.sql", "utf8");
  await db.unsafe(migration);
  await db.unsafe(migration);

  await db`delete from public.login_attempts
    where email like 'login-limit-%' or email like 'ip-limit-%'
       or ip like '203.0.113.%' or ip like '198.51.100.%'`;
  await db`delete from public.health_events
    where code = 'CRM_LOGIN_LOCKED_OUT'
      and (detail->>'email' like 'login-limit-%' or detail->>'ip' like '203.0.113.%'
           or detail->>'ip' like '198.51.100.%')`;
  await db`delete from auth.users
    where email like 'login-limit-%@example.com' or email like 'admin-login-limit-%@example.com'`;

  const user = await service.auth.admin.createUser({
    email: testEmail,
    password,
    email_confirm: true,
  });
  assert.equal(user.error, null, String(user.error));
  userId = user.data.user.id;

  const admin = await service.auth.admin.createUser({
    email: adminEmail,
    password,
    email_confirm: true,
  });
  assert.equal(admin.error, null, String(admin.error));
  adminId = admin.data.user.id;
  const promoted = await service.from("profiles").update({ role: "praxis_admin" }).eq("id", adminId);
  assert.equal(promoted.error, null, String(promoted.error));
});

afterAll(async () => {
  await db`delete from public.login_attempts
    where email like 'login-limit-%' or email like 'ip-limit-%'
       or ip like '203.0.113.%' or ip like '198.51.100.%'`;
  await db`delete from public.health_events
    where code = 'CRM_LOGIN_LOCKED_OUT'
      and (detail->>'email' like 'login-limit-%' or detail->>'ip' like '203.0.113.%'
           or detail->>'ip' like '198.51.100.%')`;
  if (userId) await db`delete from auth.users where id = ${userId}`;
  if (adminId) await db`delete from auth.users where id = ${adminId}`;
  await db.close();
});

test("gate 8: migration is idempotent and service-role only", async () => {
  const table = await db`
    select relrowsecurity from pg_class where oid = 'public.login_attempts'::regclass
  `;
  assert.equal(table[0].relrowsecurity, true);

  const policies = await db`
    select count(*)::int as count from pg_policies
    where schemaname = 'public' and tablename = 'login_attempts'
  `;
  assert.equal(policies[0].count, 0);

  const grants = await db`
    select
      has_table_privilege('anon', 'public.login_attempts', 'SELECT') as anon_select,
      has_table_privilege('authenticated', 'public.login_attempts', 'SELECT') as auth_select,
      has_table_privilege('service_role', 'public.login_attempts', 'SELECT') as service_select
  `;
  assert.equal(grants[0].anon_select, false);
  assert.equal(grants[0].auth_select, false);
  assert.equal(grants[0].service_select, true);
});

test("gates 1, 6 and 7: five email failures lock the sixth attempt and log auth health", async () => {
  authBehavior = "fail";
  authCalls = 0;
  const ip = "203.0.113.10";

  for (let index = 0; index < 5; index += 1) {
    const result = await attempt(testEmail, "wrong", ip);
    assert.equal(result.error, GENERIC);
  }
  assert.equal(authCalls, 5);

  const locked = await attempt(testEmail, "wrong", ip);
  assert.equal(locked.error, LOCKOUT);
  assert.equal(authCalls, 5, "the locked attempt must not call signInWithPassword");

  const rows = await db`
    select count(*)::int as count from public.login_attempts where email = ${testEmail}
  `;
  assert.equal(rows[0].count, 5);

  const event = await db`
    select code, module, detail from public.health_events
    where code = 'CRM_LOGIN_LOCKED_OUT' and detail->>'email' = ${testEmail}
  `;
  assert.equal(event.length, 1);
  assert.equal(event[0].module, "auth");
  assert.equal(event[0].detail.reason, "email");

  const adminClient = createClient(url, anonKey, { auth: { persistSession: false } });
  const signIn = await adminClient.auth.signInWithPassword({ email: adminEmail, password });
  assert.equal(signIn.error, null, String(signIn.error));
  const visible = await adminClient
    .from("health_events")
    .select("code, module")
    .eq("code", "CRM_LOGIN_LOCKED_OUT");
  assert.equal(visible.error, null, String(visible.error));
  assert.ok(visible.data.some((row) => row.module === "auth"));
  await adminClient.auth.signOut();
});

test("gate 2: an expired window allows the correct password again", async () => {
  await db`
    update public.login_attempts
    set attempted_at = now() - interval '16 minutes'
    where email = ${testEmail}
  `;
  authBehavior = "real";
  authCalls = 0;
  await attemptExpectingRedirect(testEmail, password, "203.0.113.11");
  assert.equal(authCalls, 1);

  const rows = await db`
    select count(*)::int as count from public.login_attempts where email = ${testEmail}
  `;
  assert.equal(rows[0].count, 0);
});

test("gate 3: a success clears the email count so the next four failures do not lock", async () => {
  const ip = "203.0.113.12";
  authBehavior = "fail";
  for (let index = 0; index < 4; index += 1) {
    assert.equal((await attempt(testEmail, "wrong", ip)).error, GENERIC);
  }
  authBehavior = "real";
  await attemptExpectingRedirect(testEmail, password, ip);

  authBehavior = "fail";
  for (let index = 0; index < 4; index += 1) {
    assert.equal((await attempt(testEmail, "wrong", ip)).error, GENERIC);
  }
  const rows = await db`
    select count(*)::int as count from public.login_attempts where email = ${testEmail}
  `;
  assert.equal(rows[0].count, 4);
  authBehavior = "real";
  await attemptExpectingRedirect(testEmail, password, ip);
});

test("gate 4: twenty failures lock the IP while another IP still signs in", async () => {
  authBehavior = "fail";
  authCalls = 0;
  const lockedIp = "198.51.100.20";
  for (let index = 0; index < 20; index += 1) {
    const email = `ip-limit-${stamp}-${index}@example.com`;
    assert.equal((await attempt(email, "wrong", lockedIp)).error, GENERIC);
  }
  assert.equal(authCalls, 20);

  const locked = await attempt(`ip-limit-${stamp}-fresh@example.com`, "wrong", lockedIp);
  assert.equal(locked.error, LOCKOUT);
  assert.equal(authCalls, 20, "the IP-locked attempt must not call signInWithPassword");

  authBehavior = "real";
  authCalls = 0;
  await attemptExpectingRedirect(testEmail, password, "198.51.100.21");
  assert.equal(authCalls, 1);
}, 30000);

test("gate 5: valid credentials sign in and redirect to /dashboard", async () => {
  authBehavior = "real";
  authCalls = 0;
  await attemptExpectingRedirect(testEmail, password, "198.51.100.22");
  assert.equal(authCalls, 1);
  assert.deepEqual(redirects, ["/dashboard"]);
});
