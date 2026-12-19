import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Login hardening gates. Wrong-password volume uses a test double so the IP
 * threshold can be exercised without tripping Supabase Auth's own limits. The
 * successful sign-ins and the admin read use real Supabase sessions.
 * Turnstile uses Cloudflare's published always-pass test pair in non-production.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP login rate-limit gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "1x00000000000000000000AA";
process.env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA";

mock.module("server-only", () => ({}));
const settingValues = new Map();
async function readSetting(key, envName) {
  const saved = settingValues.get(key)?.trim() || null;
  if (saved) return { value: saved, saved, source: "settings" };
  const value = process.env[envName]?.trim() || null;
  return { value, saved: null, source: value ? "environment" : "none" };
}

const settingWrites = [];
mock.module("@/lib/db/systemSettings", () => ({
  resolveSetting: readSetting,
  resolveSecretSetting: readSetting,
  secretLastFour: (value) => (value ? value.slice(-4) : null),
  setSystemSetting: async (key, value, adminId, options) => {
    settingWrites.push({ key, value, adminId, options });
    return {};
  },
}));

const stamp = Date.now();
const testEmail = `login-limit-${stamp}@example.com`;
const unlockEmail = `unlock-${stamp}@example.com`;
const adminEmail = `admin-login-limit-${stamp}@example.com`;
const password = `Pw-${stamp}`;
const LOCKOUT = "Too many sign-in attempts. Try again in 15 minutes.";
const GENERIC = "Email or password is incorrect.";
const CAPTCHA_FAILED = "The verification could not be confirmed. Please try again.";
const TURNSTILE_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
const INITIAL = { error: null, notice: null, captchaRequired: false };

let currentForwarded = "203.0.113.10";
let currentTrusted = "203.0.113.10";
let authCalls = 0;
let authBehavior = "fail";
let redirects = [];
let adminMode = "allow";

class RedirectSignal extends Error {
  constructor(path) {
    super(path);
    this.path = path;
  }
}

mock.module("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => {},
    delete: () => {},
  }),
  headers: async () => {
    const headers = new Headers();
    if (currentForwarded) headers.set("x-forwarded-for", currentForwarded);
    if (currentTrusted) headers.set("x-real-ip", currentTrusted);
    return headers;
  },
}));
mock.module("next/navigation", () => ({
  redirect: (path) => {
    redirects.push(path);
    throw new RedirectSignal(path);
  },
}));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));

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

let userId;
let adminId;

mock.module("@/lib/auth/admin-context", () => ({
  requireAdminContext: async () => {
    if (adminMode !== "allow") {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "test non-admin" } });
    }
    return {
      session: {
        userId: adminId,
        email: adminEmail,
        profile: { role: "praxis_admin", email: adminEmail },
      },
      supabase: service,
    };
  },
}));

const { signInAction } = await import("@/lib/auth/actions");
const { clearLoginLockout } = await import("@/app/(admin)/admin/health-actions");
const { getTurnstileConfig } = await import("@/lib/auth/turnstile");
const { saveTurnstileConfig } = await import("@/app/(admin)/admin/system/actions");

const db = connectDatabase(databaseUrl);

function form(email, suppliedPassword, token = TURNSTILE_TOKEN) {
  const data = new FormData();
  data.set("email", email);
  data.set("password", suppliedPassword);
  if (token !== null) data.set("cf-turnstile-response", token);
  return data;
}

async function attempt(email, suppliedPassword, ip, token = TURNSTILE_TOKEN) {
  currentForwarded = ip;
  currentTrusted = ip;
  return signInAction(INITIAL, form(email, suppliedPassword, token));
}

async function attemptExpectingRedirect(email, suppliedPassword, ip) {
  currentForwarded = ip;
  currentTrusted = ip;
  redirects = [];
  try {
    await signInAction(INITIAL, form(email, suppliedPassword));
  } catch (cause) {
    if (cause instanceof RedirectSignal) {
      assert.equal(cause.path, "/dashboard");
      return;
    }
    throw cause;
  }
  assert.fail("signInAction returned without redirecting");
}

async function cleanFixtures() {
  await db`delete from public.login_attempts
    where email like 'login-limit-%'
       or email like 'ip-limit-%'
       or email like 'parallel-%'
       or email like 'captcha-%'
       or email like 'unlock-%'
       or email like 'atomic-%'
       or email like 'trusted-ip-%'
       or email like 'admin-login-limit-%'
       or ip like '203.0.113.%' or ip like '198.51.100.%' or ip like '192.0.2.%'`;
  await db`delete from public.request_attempts
    where scope = 'public-login'
      and (key like '203.0.113.%' or key like '198.51.100.%' or key like '192.0.2.%')`;
  await db`delete from public.health_events
    where code = 'CRM_LOGIN_LOCKED_OUT'
      and (detail->>'email' like 'login-limit-%'
           or detail->>'email' like 'parallel-%'
           or detail->>'email' like 'captcha-%'
           or detail->>'email' like 'unlock-%'
           or detail->>'email' like 'admin-login-limit-%'
           or detail->>'ip' like '203.0.113.%'
           or detail->>'ip' like '198.51.100.%'
           or detail->>'ip' like '192.0.2.%')`;
  await db`delete from public.audit_log
    where action = 'login.lockout_cleared'
      and (detail->>'email' like 'unlock-%'
           or detail->>'email' like 'ui-%')`;
  await db`delete from auth.users
    where email like 'login-limit-%'
       or email like 'admin-login-limit-%'
       or email like 'unlock-%'
       or email like 'ui-%'`;
}

beforeAll(async () => {
  const baseMigration = readFileSync("supabase/migrations/20261130000000_login_attempts.sql", "utf8");
  const atomicMigration = readFileSync(
    "supabase/migrations/20261130000001_login_attempts_atomic.sql",
    "utf8",
  );
  const pairMigration = readFileSync(
    "supabase/migrations/20261210000900_login_lockout_pair.sql",
    "utf8",
  );
  await db.unsafe(baseMigration);
  await db.unsafe(baseMigration);
  await db.unsafe(atomicMigration);
  await db.unsafe(atomicMigration);
  await db.unsafe(pairMigration);
  await db.unsafe(pairMigration);

  await cleanFixtures();

  const user = await service.auth.admin.createUser({
    email: testEmail,
    password,
    email_confirm: true,
  });
  assert.equal(user.error, null, String(user.error));
  userId = user.data.user.id;

  const unlock = await service.auth.admin.createUser({
    email: unlockEmail,
    password,
    email_confirm: true,
  });
  assert.equal(unlock.error, null, String(unlock.error));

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
  await cleanFixtures();
  if (adminId) {
    await db`delete from public.audit_log
      where action = 'turnstile_keys_changed' and actor_id = ${adminId}`;
  }
  if (userId) await db`delete from auth.users where id = ${userId}`;
  if (adminId) await db`delete from auth.users where id = ${adminId}`;
  await db.close();
});

test("gate 10: both migrations are idempotent and the function is service-role only", async () => {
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
      has_table_privilege('service_role', 'public.login_attempts', 'SELECT') as service_select,
      has_function_privilege('anon', 'public.record_login_attempt(text, text)', 'EXECUTE') as anon_exec,
      has_function_privilege('authenticated', 'public.record_login_attempt(text, text)', 'EXECUTE') as auth_exec,
      has_function_privilege('service_role', 'public.record_login_attempt(text, text)', 'EXECUTE') as service_exec
  `;
  assert.equal(grants[0].anon_select, false);
  assert.equal(grants[0].auth_select, false);
  assert.equal(grants[0].service_select, true);
  assert.equal(grants[0].anon_exec, false);
  assert.equal(grants[0].auth_exec, false);
  assert.equal(grants[0].service_exec, true);
});

test("gate 1: the atomic function serializes 20 parallel inserts for one email", async () => {
  const email = `atomic-${stamp}@example.com`;
  const ip = "192.0.2.44";
  const results = await Promise.all(
    Array.from({ length: 20 }, () =>
      db`select * from public.record_login_attempt(${email}, ${ip})`,
    ),
  );
  const counts = results.map((rows) => rows[0].email_count).sort((a, b) => a - b);
  assert.deepEqual(
    counts,
    Array.from({ length: 20 }, (_, index) => index + 1),
  );
  const final = results.find((rows) => rows[0].email_count === 20);
  assert.equal(final[0].email_locked, true);
  assert.equal(final[0].ip_locked, true);
});

test("gate 1: twenty parallel sign-ins reach Auth, then the 21st is blocked", async () => {
  const email = `parallel-${stamp}@example.com`;
  const ip = "203.0.113.30";
  currentForwarded = ip;
  currentTrusted = ip;
  authBehavior = "fail";
  authCalls = 0;

  const results = await Promise.all(
    Array.from({ length: 20 }, () => signInAction(INITIAL, form(email, "wrong"))),
  );
  const generic = results.filter((result) => result.error === GENERIC).length;
  const reached = authCalls;
  assert.equal(generic, reached, "every password failure that reached Auth was recorded");
  assert.ok(reached > 0 && reached <= 20, `reached Auth: ${reached}`);

  const rows = await db`
    select count(*)::int as count from public.login_attempts where email = ${email}
  `;
  assert.equal(rows[0].count, reached);

  const locked = await attempt(email, "wrong", ip);
  assert.equal(locked.error, LOCKOUT);
  assert.equal(authCalls, reached, "the locked attempt must not call signInWithPassword");
  console.log(`gate 1 parallel attempts that reached Supabase Auth: ${reached} of 20`);
});

test("gate 2: five sequential failures lock the sixth attempt", async () => {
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
  assert.equal(locked.captchaRequired, false);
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
  assert.equal(event[0].detail.reason, "pair");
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

test("gate 2: a success clears the email count so the next four failures do not lock", async () => {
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
}, 30000);

test("gate 2: twenty failures lock the IP while another IP still signs in", async () => {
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

test("gate 2: valid credentials sign in and redirect to /dashboard", async () => {
  authBehavior = "real";
  authCalls = 0;
  await attemptExpectingRedirect(testEmail, password, "198.51.100.22");
  assert.equal(authCalls, 1);
  assert.deepEqual(redirects, ["/dashboard"]);
});

test("gate 3: no CAPTCHA at 0-2 failures, required at 3", async () => {
  const email = `captcha-${stamp}@example.com`;
  const ip = "203.0.113.40";
  authBehavior = "fail";

  assert.equal((await attempt(email, "wrong", ip)).captchaRequired, false);
  assert.equal((await attempt(email, "wrong", ip)).captchaRequired, false);
  assert.equal((await attempt(email, "wrong", ip)).captchaRequired, true);
});

test("gate 4: an empty CAPTCHA token is rejected before Auth and records no attempt", async () => {
  const email = `captcha-${stamp}@example.com`;
  const ip = "203.0.113.40";
  authBehavior = "fail";
  authCalls = 0;

  const before = await db`
    select count(*)::int as count from public.login_attempts where email = ${email}
  `;
  const result = await attempt(email, "wrong", ip, "");
  assert.equal(result.error, CAPTCHA_FAILED);
  assert.equal(result.captchaRequired, true);
  assert.equal(authCalls, 0, "a failed CAPTCHA must not call signInWithPassword");

  const after = await db`
    select count(*)::int as count from public.login_attempts where email = ${email}
  `;
  assert.equal(after[0].count, before[0].count, "a failed CAPTCHA is not a password guess");
});

test("gate 5: solving the CAPTCHA does not reset the count; the fifth failure locks", async () => {
  const email = `captcha-${stamp}@example.com`;
  const ip = "203.0.113.40";
  authBehavior = "fail";
  authCalls = 0;

  assert.equal((await attempt(email, "wrong", ip)).error, GENERIC);
  assert.equal((await attempt(email, "wrong", ip)).error, GENERIC);
  assert.equal(authCalls, 2);

  const locked = await attempt(email, "wrong", ip);
  assert.equal(locked.error, LOCKOUT);
  assert.equal(authCalls, 2, "the locked attempt must not call signInWithPassword");
});

test("gate 6: an admin can clear a lockout and the next correct sign-in succeeds", async () => {
  const email = unlockEmail;
  const ip = "203.0.113.50";
  authBehavior = "fail";
  authCalls = 0;

  for (let index = 0; index < 5; index += 1) {
    assert.equal((await attempt(email, "wrong", ip)).error, GENERIC);
  }
  assert.equal((await attempt(email, "wrong", ip)).error, LOCKOUT);

  const event = await db`
    select id from public.health_events
    where code = 'CRM_LOGIN_LOCKED_OUT' and detail->>'email' = ${email}
    order by last_seen_at desc limit 1
  `;
  assert.equal(event.length, 1);

  const cleared = await clearLoginLockout(email, event[0].id);
  assert.equal(cleared.error, null, cleared.error);
  assert.equal(cleared.cleared, true);
  assert.equal(cleared.notice, `Lockout cleared for ${email}.`);

  const rows = await db`
    select count(*)::int as count from public.login_attempts where email = ${email}
  `;
  assert.equal(rows[0].count, 0);

  authBehavior = "real";
  authCalls = 0;
  await attemptExpectingRedirect(email, password, ip);
  assert.equal(authCalls, 1);
});

test("gate 7: a non-admin is refused by the existing admin guard", async () => {
  const event = await db`
    select id from public.health_events
    where code = 'CRM_LOGIN_LOCKED_OUT' and detail->>'email' = ${unlockEmail}
    order by last_seen_at desc limit 1
  `;
  adminMode = "deny";
  try {
    const denied = await clearLoginLockout(unlockEmail, event[0].id);
    assert.match(denied.error ?? "", /CRM_UNAUTHORIZED/);
    assert.equal(denied.cleared, false);
  } finally {
    adminMode = "allow";
  }
});

test("gate 8: clearing a lockout writes an audit row naming the admin and email", async () => {
  const audit = await db`
    select actor_id, actor_role, detail from public.audit_log
    where action = 'login.lockout_cleared' and detail->>'email' = ${unlockEmail}
  `;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].actor_id, adminId);
  assert.equal(audit[0].actor_role, "praxis_admin");
  assert.equal(audit[0].detail.email, unlockEmail);
  assert.equal(audit[0].detail.deleted, 5);
});

test("gate 8: a second clear reports no lockout and writes no second audit row", async () => {
  const event = await db`
    select id from public.health_events
    where code = 'CRM_LOGIN_LOCKED_OUT' and detail->>'email' = ${unlockEmail}
    order by last_seen_at desc limit 1
  `;
  const cleared = await clearLoginLockout(unlockEmail, event[0].id);
  assert.equal(cleared.error, null, cleared.error);
  assert.equal(cleared.cleared, false);
  assert.equal(cleared.notice, "No lockout found for that email.");

  const audit = await db`
    select count(*)::int as count from public.audit_log
    where action = 'login.lockout_cleared' and detail->>'email' = ${unlockEmail}
  `;
  assert.equal(audit[0].count, 1);
});

test("the Turnstile settings action encrypts the secret", async () => {
  settingWrites.length = 0;
  const data = new FormData();
  data.set("siteKey", "saved-site-key");
  data.set("secretKey", "saved-secret-key");

  const result = await saveTurnstileConfig(
    { error: null, notice: null, fields: {} },
    data,
  );
  assert.equal(result.error, null);
  assert.equal(result.notice, "Turnstile keys saved.");

  const site = settingWrites.find((write) => write.key === "turnstile_site_key");
  const secret = settingWrites.find((write) => write.key === "turnstile_secret_key");
  assert.equal(site?.value, "saved-site-key");
  assert.equal(secret?.value, "saved-secret-key");
  assert.equal(secret?.options?.encrypted, true);
  assert.equal(site?.options?.encrypted, undefined);
});

test("turnstile reads a secret saved in system_settings", async () => {
  const site = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const secret = process.env.TURNSTILE_SECRET_KEY;
  delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
  settingValues.set("turnstile_site_key", "saved-site-key");
  settingValues.set("turnstile_secret_key", "saved-secret-key");

  try {
    const config = await getTurnstileConfig();
    assert.equal(config.siteKey, "saved-site-key");
    assert.equal(config.secretKey, "saved-secret-key");
    assert.equal(config.siteSource, "settings");
    assert.equal(config.secretSource, "settings");
  } finally {
    settingValues.delete("turnstile_site_key");
    settingValues.delete("turnstile_secret_key");
    if (site !== undefined) process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = site;
    if (secret !== undefined) process.env.TURNSTILE_SECRET_KEY = secret;
  }
});

test("gate 9: a forged first x-forwarded-for entry does not poison the trusted IP", async () => {
  const email = `trusted-ip-${stamp}@example.com`;
  const trustedIp = "203.0.113.77";
  authBehavior = "fail";

  currentForwarded = `1.2.3.4, ${trustedIp}`;
  currentTrusted = trustedIp;
  const result = await signInAction(INITIAL, form(email, "wrong"));
  assert.equal(result.error, GENERIC);

  const rows = await db`
    select ip from public.login_attempts where email = ${email}
  `;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ip, trustedIp);
  assert.notEqual(rows[0].ip, "1.2.3.4");
});
