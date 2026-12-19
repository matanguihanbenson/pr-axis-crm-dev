import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * SEC-102. A GET of the public booking page takes a durable budget per address
 * and slug, held in the database, and the plain page document carries a short
 * shared cache header.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP booking page limit gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";

mock.module("server-only", () => ({}));

const { BOOKING_PAGE_LIMIT, recordBookingPageView } = await import(
  "@/lib/db/booking-page-views"
);
const { NextRequest } = await import("next/server");
const { proxy } = await import("@/proxy");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const usedSlugs = [];

function newSlug(label) {
  const slug = `booking-page-${label}-${stamp}`;
  usedSlugs.push(slug);
  return slug;
}

function bookingRequest(slug, ip, init = {}) {
  return new NextRequest(`http://localhost/booking/${slug}`, {
    ...init,
    headers: { "x-vercel-forwarded-for": ip, ...(init.headers ?? {}) },
  });
}

function manageRequest(token, ip) {
  return new NextRequest(`http://localhost/manage/${token}`, {
    headers: { "x-real-ip": ip },
  });
}

beforeAll(async () => {
  const migration = readFileSync(
    "supabase/migrations/20261210000500_booking_page_limit.sql",
    "utf8",
  );
  await db.unsafe(migration);
  await db.unsafe(migration);
  const requestAttempts = readFileSync(
    "supabase/migrations/20261211000100_request_attempts.sql",
    "utf8",
  );
  await db.unsafe(requestAttempts);
  await db.unsafe(requestAttempts);
  const abuseLimits = readFileSync(
    "supabase/migrations/20261219000000_public_abuse_limits.sql",
    "utf8",
  );
  await db.unsafe(abuseLimits);
  await db.unsafe(abuseLimits);
  await db`delete from public.request_attempts
    where scope = 'public-booking'
      and key in ('unknown', '198.18.32.1', '198.18.33.1', '198.18.33.2', '198.18.33.3', '198.18.33.4')`;
  await db`delete from public.request_attempts where scope = 'public-manage' and key = '198.18.34.1'`;
  await db`delete from public.health_events
    where code = 'CRM_RATE_LIMITED' and tenant_id is null`;
});

afterAll(async () => {
  await db`delete from public.booking_page_views where slug like ${`booking-page-%-${stamp}`}`;
  await db`delete from public.request_attempts
    where scope = 'public-booking'
      and key in ('unknown', '198.18.32.1', '198.18.33.1', '198.18.33.2', '198.18.33.3', '198.18.33.4')`;
  await db`delete from public.request_attempts where scope = 'public-manage' and key = '198.18.34.1'`;
  await db`delete from public.health_events
    where code = 'CRM_RATE_LIMITED' and tenant_id is null`;
  await db.close();
});

test("the durable counter allows thirty page reads and refuses the thirty-first", async () => {
  const slug = newSlug("limit");
  for (let index = 0; index < BOOKING_PAGE_LIMIT; index += 1) {
    const view = await recordBookingPageView("198.18.30.1", slug);
    assert.equal(view.ok, true, view.ok ? "" : JSON.stringify(view.error.detail));
    assert.equal(view.data.allowed, true, `view ${index + 1} fits the budget`);
  }

  const refused = await recordBookingPageView("198.18.30.1", slug);
  assert.equal(refused.ok, true);
  assert.equal(refused.data.allowed, false);
  assert.equal(refused.data.count, BOOKING_PAGE_LIMIT);
});

test("the budget is per address and per slug", async () => {
  const spent = newSlug("per-key");
  for (let index = 0; index < BOOKING_PAGE_LIMIT; index += 1) {
    await recordBookingPageView("198.18.31.1", spent);
  }

  const blocked = await recordBookingPageView("198.18.31.1", spent);
  assert.equal(blocked.data.allowed, false);

  const otherAddress = await recordBookingPageView("198.18.31.2", spent);
  assert.equal(otherAddress.data.allowed, true, "another address keeps its own budget");

  const otherSlug = await recordBookingPageView("198.18.31.1", newSlug("other-slug"));
  assert.equal(otherSlug.data.allowed, true, "another slug keeps its own budget");
});

test("the proxy answers the thirty-first GET with 429 and a short cache header on the rest", async () => {
  const slug = newSlug("proxy");
  const ip = "198.18.32.1";

  for (let index = 0; index < BOOKING_PAGE_LIMIT; index += 1) {
    const response = await proxy(bookingRequest(slug, ip));
    assert.equal(response.status, 200, `request ${index + 1} is served`);
    assert.equal(
      response.headers.get("cache-control"),
      "public, max-age=0, s-maxage=15, stale-while-revalidate=45",
      "the plain page document is shared for a short time",
    );
  }

  const limited = await proxy(bookingRequest(slug, ip));
  assert.equal(limited.status, 429);
  const body = await limited.json();
  assert.equal(body.code, "CRM_RATE_LIMITED");

  const rows = await db`select occurrences, detail from public.health_events
    where code = 'CRM_RATE_LIMITED' and detail->>'scope' = 'booking_page'`;
  assert.equal(rows.length, 1, "one merged row counts the refusals");
  assert.equal(rows[0].occurrences, 1, "the refusal is counted once");
  assert.equal(rows[0].detail.slug, slug);
  assert.equal(rows[0].detail.limit, BOOKING_PAGE_LIMIT);
});

test("the manage route keeps one sixty-read address budget when the token changes", async () => {
  const firstToken = "a".repeat(48);
  const secondToken = "b".repeat(48);
  const ip = "198.18.34.1";
  await db`delete from public.request_attempts where scope = 'public-manage' and key = ${ip}`;

  for (let index = 0; index < 60; index += 1) {
    const response = await proxy(manageRequest(firstToken, ip));
    assert.equal(response.status, 200, `manage read ${index + 1} is served`);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }

  const limited = await proxy(manageRequest(secondToken, ip));
  assert.equal(limited.status, 429, "a new manage token does not reset the address budget");
  const body = await limited.json();
  assert.equal(body.code, "CRM_RATE_LIMITED");
});

test("a POST, a test-mode read and an RSC read take no shared cache header", async () => {
  const slug = newSlug("variants");
  const ip = "198.18.33.1";

  const post = await proxy(bookingRequest(slug, ip, { method: "POST" }));
  assert.notEqual(post.status, 429, "the page guard counts GET only");

  const testMode = await proxy(
    bookingRequest(slug, ip, { headers: { "x-vercel-forwarded-for": ip } }),
  );
  assert.equal(testMode.status, 200, "the budget was not spent by the POST");

  const withFlag = await proxy(
    new NextRequest(`http://localhost/booking/${slug}?test=1`, {
      headers: { "x-vercel-forwarded-for": "198.18.33.2" },
    }),
  );
  assert.doesNotMatch(withFlag.headers.get("cache-control") ?? "", /s-maxage/, "test mode stays private");

  const rsc = await proxy(
    new NextRequest(`http://localhost/booking/${slug}`, {
      headers: { "x-vercel-forwarded-for": "198.18.33.3", rsc: "1" },
    }),
  );
  assert.doesNotMatch(rsc.headers.get("cache-control") ?? "", /s-maxage/, "a data read stays private");

  const signedIn = await proxy(
    new NextRequest(`http://localhost/booking/${slug}`, {
      headers: {
        "x-vercel-forwarded-for": "198.18.33.4",
        cookie: "sb-example-auth-token=abc",
      },
    }),
  );
  assert.doesNotMatch(
    signedIn.headers.get("cache-control") ?? "",
    /s-maxage/,
    "a request with a session cookie is never shared",
  );
});
