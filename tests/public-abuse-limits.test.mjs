import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Public abuse limits (D-510): the booking submit, quote answer and sign-in
 * actions each hold a durable per-address count in Postgres, answer a refusal
 * with a plain wait line, and change nothing when refused.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP public abuse limits gate: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";

mock.module("server-only", () => ({}));

let currentIp = "198.18.70.2";
mock.module("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => new Headers({ "x-real-ip": currentIp }),
}));
mock.module("next/navigation", () => ({
  redirect: (path) => {
    throw new Error(`unexpected redirect: ${path}`);
  },
}));
mock.module("@/lib/auth/turnstile", () => ({
  verifyTurnstile: async () => true,
  getTurnstileConfig: async () => ({
    siteKey: null,
    secretKey: null,
    siteSource: "none",
    secretSource: "none",
  }),
}));

let authCalls = 0;
const serverModule = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({
  ...serverModule,
  getServerSupabase: async () => ({
    auth: {
      signInWithPassword: async () => {
        authCalls += 1;
        return {
          data: { user: null, session: null },
          error: new Error("Invalid login credentials"),
        };
      },
    },
  }),
}));

const triggerModule = await import("@/lib/n8n/triggers");
mock.module("@/lib/n8n/triggers", () => ({
  ...triggerModule,
  triggerBookingCreated: async () => ({ ok: true }),
}));

const {
  PUBLIC_ABUSE_LIMITS,
  LOGIN_FAILURE_DELAY,
  abuseLimitMessage,
  loginFailureDelayMs,
  waitTimeText,
} = await import("@/lib/security/public-limits");
const { enforcePublicAbuseLimit } = await import("@/lib/security/public-abuse");
const { createBookingAction } = await import("@/app/booking/[slug]/actions");
const { answerQuoteAction } = await import("@/app/q/[token]/actions");
const { signInAction } = await import("@/lib/auth/actions");
const { createQuote, markQuote } = await import("@/lib/db/quotes");
const { writeQuoteLink } = await import("@/lib/db/quote-links");

// An acceptance needs a name and a signature, so the answered calls carry both.
const ACCEPTANCE = {
  signerName: "Ana Cruz",
  signatureImage: `data:image/png;base64,${"A".repeat(64)}`,
};

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const bookingTenants = [];
const quoteTenants = [];
const GENERIC_LOGIN = "Email or password is incorrect.";
const INITIAL_LOGIN = { error: null, notice: null, captchaRequired: false };

const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

let bookingTenant;
let quoteTenantId;
let quotePersonId;
let sequence = 0;

function futureDate(days = 5) {
  return new Date(Date.now() + days * 24 * 60 * 60_000).toISOString().slice(0, 10);
}

function testIp(last) {
  return `198.18.70.${last}`;
}

function bookingInput(overrides = {}) {
  const n = ++sequence;
  const date = overrides.date ?? futureDate(5);
  return {
    slug: bookingTenant.booking_token,
    date,
    start: overrides.start ?? `${date}T10:00:00.000Z`,
    name: `Abuse Limit Lead ${n}`,
    phone: `+1555${String(stamp).slice(-5)}${String(n).padStart(4, "0")}`.slice(0, 20),
    email: `abuse-limit-${stamp}-${n}@example.com`,
    meeting: "phone",
    notes: "",
    serviceId: null,
    formStartedAt: new Date(Date.now() - 5000).toISOString(),
    isTest: false,
    token: `abuse-limit-visitor-${stamp}-${n}`,
    website: "",
    ...overrides,
  };
}

function loginForm(email) {
  const data = new FormData();
  data.set("email", email);
  data.set("password", "wrong-password");
  return data;
}

async function makeOpenQuote(label) {
  const made = await createQuote(service, quoteTenantId, {
    title: `Abuse limit ${label} ${stamp}`,
    contactId: quotePersonId,
    serviceId: null,
    validUntil: "2099-12-31",
    note: null,
    lines: [{ description: `${label} line`, quantity: 1, unitPriceCents: 1200 }],
  });
  assert.equal(made.ok, true, made.ok ? "" : made.error.message);
  assert.equal(made.data.saved, true, JSON.stringify(made));
  const id = made.data.id;
  const sent = await markQuote(service, quoteTenantId, id, "sent", new Date());
  assert.equal(sent.ok, true, String(sent.error));
  const token = `${label}${stamp}${"0".repeat(48)}`.slice(0, 48);
  const linked = await writeQuoteLink(service, quoteTenantId, id, token, new Date());
  assert.equal(linked.ok, true, String(linked.error));
  assert.equal(linked.data, true);
  return { id, token };
}

async function seedSpentBudget(scope, ip, limit) {
  await service.from("request_attempts").delete().eq("scope", scope).eq("key", ip);
  const { error } = await service.from("request_attempts").insert(
    Array.from({ length: limit }, () => ({ scope, key: ip })),
  );
  assert.equal(error, null, String(error));
}

async function cleanRequestAttempts() {
  await db`delete from public.request_attempts
    where scope in ('public-booking-submit', 'public-quote-answer', 'public-login')
      and key like '198.18.70.%'`;
}

async function cleanFixtures() {
  await cleanRequestAttempts();
  await db`delete from public.login_attempts
    where email like ${`abuse-limit-${stamp}%`}`;
  await db`delete from public.health_events
    where code = 'CRM_LOGIN_LOCKED_OUT'
      and detail->>'email' like ${`abuse-limit-${stamp}%`}`;
}

beforeAll(async () => {
  const migration = readFileSync(
    "supabase/migrations/20261219000000_public_abuse_limits.sql",
    "utf8",
  );
  await db.unsafe(migration);
  await db.unsafe(migration);
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await cleanFixtures();

  const booking = await service
    .from("tenants")
    .insert({
      slug: `abuse-limit-booking-${stamp}`,
      business_name: "Abuse Limit Booking",
      status: "active",
      timezone: "UTC",
      currency_code: "USD",
      business_hours: OPEN_ALL_WEEK,
      booking_slot_minutes: 30,
      booking_max_per_hour: 1,
      booking_max_per_day: null,
      booking_meeting_methods: [{ id: "phone", label: "Phone call", details: "" }],
      booking_link_active: true,
    })
    .select("id, slug, booking_token")
    .single();
  assert.equal(booking.error, null, String(booking.error));
  bookingTenant = booking.data;
  bookingTenants.push(bookingTenant.id);
  const bookingModule = await service.from("tenant_modules").upsert(
    {
      tenant_id: bookingTenant.id,
      module_id: "booking_page",
      enabled: true,
      enabled_at: new Date().toISOString(),
    },
    { onConflict: "tenant_id,module_id" },
  );
  assert.equal(bookingModule.error, null, String(bookingModule.error));

  const quote = await service
    .from("tenants")
    .insert({
      slug: `abuse-limit-quote-${stamp}`,
      business_name: "Abuse Limit Quote",
      status: "active",
      timezone: "UTC",
      currency_code: "USD",
    })
    .select("id")
    .single();
  assert.equal(quote.error, null, String(quote.error));
  quoteTenantId = quote.data.id;
  quoteTenants.push(quoteTenantId);

  const person = await service
    .from("contacts")
    .insert({
      tenant_id: quoteTenantId,
      name: "Abuse Limit Buyer",
      phone: `+1555${String(stamp).slice(-5)}7777`.slice(0, 20),
      source: "manual",
    })
    .select("id")
    .single();
  assert.equal(person.error, null, String(person.error));
  quotePersonId = person.data.id;

  await cleanRequestAttempts();
}, 90_000);

afterAll(async () => {
  await cleanFixtures();
  for (const tenantId of bookingTenants) {
    await service.from("booking_attempts").delete().eq("tenant_id", tenantId);
    await service.from("booking_presence").delete().eq("tenant_id", tenantId);
    await service.from("appointments").delete().eq("tenant_id", tenantId);
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("tenant_modules").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const tenantId of quoteTenants) {
    await service.from("quotes").delete().eq("tenant_id", tenantId);
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("the chosen numbers and wait lines are kept in one limits file", () => {
  assert.deepEqual(PUBLIC_ABUSE_LIMITS.bookingSubmit, {
    scope: "public-booking-submit",
    limit: 10,
    windowSeconds: 600,
  });
  assert.deepEqual(PUBLIC_ABUSE_LIMITS.quoteAnswer, {
    scope: "public-quote-answer",
    limit: 10,
    windowSeconds: 600,
  });
  assert.deepEqual(PUBLIC_ABUSE_LIMITS.loginAttempt, {
    scope: "public-login",
    limit: 30,
    windowSeconds: 600,
  });

  assert.equal(waitTimeText(1), "1 second");
  assert.equal(waitTimeText(45), "45 seconds");
  assert.equal(waitTimeText(60), "1 minute");
  assert.equal(waitTimeText(601), "11 minutes");
  assert.equal(
    abuseLimitMessage(600),
    "You are doing that too quickly. Try again in 10 minutes.",
  );

  assert.deepEqual(
    [0, 1, 2, 3, 9, 10, 50].map((count) => loginFailureDelayMs(count)),
    [0, 100, 200, 300, 900, LOGIN_FAILURE_DELAY.maxMs, LOGIN_FAILURE_DELAY.maxMs],
  );
  assert.ok(loginFailureDelayMs(2) > loginFailureDelayMs(1), "the delay grows with failures");
  assert.ok(loginFailureDelayMs(50) <= LOGIN_FAILURE_DELAY.maxMs, "the delay is capped");
});

test("under the ceiling passes, the next attempt is refused with a wait, and another address is unaffected", async () => {
  const kinds = [
    ["bookingSubmit", testIp(10), testIp(11)],
    ["quoteAnswer", testIp(20), testIp(21)],
    ["loginAttempt", testIp(30), testIp(31)],
  ];

  for (const [kind, usedIp, freshIp] of kinds) {
    const rule = PUBLIC_ABUSE_LIMITS[kind];
    for (let index = 0; index < rule.limit; index += 1) {
      const allowed = await enforcePublicAbuseLimit(kind, usedIp);
      assert.equal(allowed.ok, true, `${kind} attempt ${index + 1} fits the ceiling`);
    }

    const refused = await enforcePublicAbuseLimit(kind, usedIp);
    assert.equal(refused.ok, false, `${kind} at the ceiling is refused`);
    assert.match(refused.error, /You are doing that too quickly\. Try again in \d+ minutes?\./);
    assert.ok(refused.retryAfterSeconds > 0 && refused.retryAfterSeconds <= rule.windowSeconds);

    const other = await enforcePublicAbuseLimit(kind, freshIp);
    assert.equal(other.ok, true, `${kind} on another address is unaffected`);
  }
}, 60_000);

test("a refused booking answers with the wait and creates no contact or appointment", async () => {
  const ip = testIp(40);
  await seedSpentBudget(PUBLIC_ABUSE_LIMITS.bookingSubmit.scope, ip, PUBLIC_ABUSE_LIMITS.bookingSubmit.limit);
  currentIp = ip;

  const refused = await createBookingAction(bookingInput());
  assert.ok(refused.error, "the booking is refused");
  assert.match(refused.error, /You are doing that too quickly\. Try again in 10 minutes\./);
  assert.equal(refused.when, null);

  const contacts = await service
    .from("contacts")
    .select("id")
    .eq("tenant_id", bookingTenant.id);
  assert.equal(contacts.error, null, String(contacts.error));
  assert.equal(contacts.data.length, 0, "a refused booking creates no contact");
  const appointments = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", bookingTenant.id);
  assert.equal(appointments.error, null, String(appointments.error));
  assert.equal(appointments.data.length, 0, "a refused booking creates no appointment");

  currentIp = testIp(41);
  const date = futureDate(5);
  const allowed = await createBookingAction(bookingInput({ date, start: `${date}T11:00:00.000Z` }));
  assert.equal(allowed.error, null, String(allowed.error));
  assert.ok(allowed.when);
  const created = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", bookingTenant.id);
  assert.equal(created.error, null, String(created.error));
  assert.equal(created.data.length, 1, "another address books normally");
});

test("a refused quote leaves the row alone and another address can still answer", async () => {
  const quote = await makeOpenQuote("qa");
  const ip = testIp(50);
  await seedSpentBudget(PUBLIC_ABUSE_LIMITS.quoteAnswer.scope, ip, PUBLIC_ABUSE_LIMITS.quoteAnswer.limit);
  currentIp = ip;

  const before = (
    await service
      .from("quotes")
      .select("status, token_used_at, decided_at, answer_source")
      .eq("id", quote.id)
      .single()
  ).data;

  const refused = await answerQuoteAction(quote.token, "accepted", ACCEPTANCE);
  assert.equal(refused.saved, null);
  assert.match(refused.error, /You are doing that too quickly\. Try again in 10 minutes\./);

  const missing = await answerQuoteAction("not-a-real-token-at-all", "accepted");
  assert.equal(missing.error, refused.error, "a wrong token gets the same wait line, so no record is leaked");

  const after = (
    await service
      .from("quotes")
      .select("status, token_used_at, decided_at, answer_source")
      .eq("id", quote.id)
      .single()
  ).data;
  assert.deepEqual(after, before, "a refused quote changes nothing");

  currentIp = testIp(51);
  const answered = await answerQuoteAction(quote.token, "accepted", ACCEPTANCE);
  assert.equal(answered.error, null, String(answered.error));
  assert.equal(answered.saved, "accepted");
  const saved = (
    await service
      .from("quotes")
      .select("status, answer_source")
      .eq("id", quote.id)
      .single()
  ).data;
  assert.equal(saved.status, "accepted");
  assert.equal(saved.answer_source, "customer");
});

test("login gets a growing delay for repeated failures on one email", async () => {
  const email = `abuse-limit-${stamp}-delay@example.com`;
  const durations = [];

  // The first sign-in pays module and database warm-up, which is not part of
  // the delay and can be slower than a 200ms wait. Warm the path on another
  // address first so the three timed calls start from the same place.
  currentIp = testIp(59);
  await signInAction(INITIAL_LOGIN, loginForm(`abuse-limit-${stamp}-warm@example.com`));

  for (let index = 0; index < 3; index += 1) {
    currentIp = testIp(60 + index);
    const started = performance.now();
    const result = await signInAction(INITIAL_LOGIN, loginForm(email));
    durations.push(performance.now() - started);
    assert.equal(result.error, GENERIC_LOGIN);
    assert.equal(result.captchaRequired, index === 2, "the CAPTCHA appears after the third failure");
  }

  assert.ok(durations[1] >= 90, `second failure waits for 100ms, took ${durations[1]}ms`);
  assert.ok(durations[2] >= 190, `third failure waits for 200ms, took ${durations[2]}ms`);
  assert.ok(durations[2] > durations[0], "the later failure is slower than the first");
  assert.ok(loginFailureDelayMs(2) > loginFailureDelayMs(1));
}, 30_000);

test("the login address ceiling refuses before Auth and another address still reaches it", async () => {
  const ip = testIp(70);
  await seedSpentBudget(PUBLIC_ABUSE_LIMITS.loginAttempt.scope, ip, PUBLIC_ABUSE_LIMITS.loginAttempt.limit);
  const limitedEmail = `abuse-limit-${stamp}-limited@example.com`;

  currentIp = ip;
  authCalls = 0;
  const refused = await signInAction(INITIAL_LOGIN, loginForm(limitedEmail));
  assert.match(refused.error, /You are doing that too quickly\. Try again in 10 minutes\./);
  assert.equal(refused.captchaRequired, false);
  assert.equal(authCalls, 0, "the refused sign-in never reaches Supabase Auth");
  const attempts = await db`select count(*)::int as count from public.login_attempts
    where email = ${limitedEmail}`;
  assert.equal(attempts[0].count, 0, "the refused sign-in records no failure");

  currentIp = testIp(71);
  const peerEmail = `abuse-limit-${stamp}-peer@example.com`;
  const allowed = await signInAction(INITIAL_LOGIN, loginForm(peerEmail));
  assert.equal(allowed.error, GENERIC_LOGIN, "another address still gets the normal answer");
  assert.equal(authCalls, 1);
});
