import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * SEC-304. The route budget is durable and shared, so a deploy or a second
 * instance does not reset it, and the key comes from a header the host sets.
 */

const databaseUrl = databaseUrlFromEnv();
if (!databaseUrl) {
  console.log("SKIP request attempt gates: DATABASE_URL is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
mock.module("server-only", () => ({}));

const { recordRequestAttempt } = await import("@/lib/db/request-attempts");
const { resolveTrustedAddress } = await import("@/lib/http/client-address");

const db = connectDatabase(databaseUrl);
const scope = `request-attempts-qa-${Date.now()}`;

beforeAll(async () => {
  const migration = readFileSync(
    "supabase/migrations/20261211000100_request_attempts.sql",
    "utf8",
  );
  await db.unsafe(migration);
  await db.unsafe(migration);
  const abuseLimits = readFileSync(
    "supabase/migrations/20261219000000_public_abuse_limits.sql",
    "utf8",
  );
  await db.unsafe(abuseLimits);
  await db.unsafe(abuseLimits);
});

afterAll(async () => {
  await db`delete from public.request_attempts where scope = ${scope}`;
  await db.close();
});

test("the durable counter allows the limit and refuses the next attempt", async () => {
  for (let index = 0; index < 3; index += 1) {
    const attempt = await recordRequestAttempt(`${scope}-limit`, "198.18.60.1", 3, 60);
    assert.equal(attempt.ok, true, attempt.ok ? "" : attempt.error.message);
    assert.equal(attempt.data.allowed, true, `attempt ${index + 1} fits the budget`);
  }

  const refused = await recordRequestAttempt(`${scope}-limit`, "198.18.60.1", 3, 60);
  assert.equal(refused.ok, true);
  assert.equal(refused.data.allowed, false);
  assert.equal(refused.data.count, 3);
  assert.ok(refused.data.retryAfterSeconds > 0 && refused.data.retryAfterSeconds <= 60);
});

test("twenty simultaneous attempts take exactly the budget, as two instances would", async () => {
  const results = await Promise.all(
    Array.from({ length: 20 }, () =>
      recordRequestAttempt(`${scope}-race`, "198.18.61.1", 10, 60),
    ),
  );
  const allowed = results.filter((result) => result.ok && result.data.allowed);
  assert.equal(allowed.length, 10);

  const rows = await db`select count(*)::int as count from public.request_attempts
    where scope = ${`${scope}-race`} and key = '198.18.61.1'`;
  assert.equal(rows[0].count, 10, "a refusal writes no row");
});

test("a forwarded header is trusted only when the host marks the request", () => {
  const spoof = new Headers({ "x-vercel-forwarded-for": "203.0.113.9" });
  assert.equal(resolveTrustedAddress(spoof), "unknown");

  const vercel = new Headers({
    "x-vercel-forwarded-for": "203.0.113.9",
    "x-vercel-id": "iad1::abc",
  });
  assert.equal(resolveTrustedAddress(vercel), "203.0.113.9");

  const proxy = new Headers({ "x-real-ip": "198.51.100.4" });
  assert.equal(resolveTrustedAddress(proxy), "198.51.100.4");
});
