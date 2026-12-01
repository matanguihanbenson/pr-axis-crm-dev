import { afterAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * Shared call-ledger gates. Runs against the dev database, so it also proves
 * the ledger is reachable with the service role and that a claim, a completed
 * call, and a released claim behave as the route assumes.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP telephony call ledger gates: dev Supabase is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const {
  claimTelephonyCall,
  completeTelephonyCall,
  releaseTelephonyCall,
  TELEPHONY_PROCESSING_LEASE_SECONDS,
  TELEPHONY_PROCESSED_TTL_SECONDS,
} = await import("@/lib/db/telephony-replay");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const prefix = `qa-${stamp}-`;
const startedAt = new Date().toISOString();

afterAll(async () => {
  await service
    .from("system_settings")
    .delete()
    .like("key", "telephony_replay:%")
    .gte("updated_at", startedAt);
});

test("the in-flight lease is five minutes and a processed call is kept for a day", () => {
  assert.equal(TELEPHONY_PROCESSING_LEASE_SECONDS, 300);
  assert.equal(TELEPHONY_PROCESSED_TTL_SECONDS, 86_400);
});

test("the first claim is new and a second claim is in flight", async () => {
  const key = `${prefix}repeat`;
  assert.deepEqual(await claimTelephonyCall(service, key), { ok: true, state: "new" });
  assert.deepEqual(await claimTelephonyCall(service, key), {
    ok: true,
    state: "processing",
  });
});

test("a completed call is a duplicate and a retry cannot claim it again", async () => {
  const key = `${prefix}done`;
  assert.equal((await claimTelephonyCall(service, key)).state, "new");
  assert.deepEqual(await completeTelephonyCall(service, key), { ok: true });
  assert.equal((await claimTelephonyCall(service, key)).state, "processed");
  // Completing a call is not undone by the short in-flight lease.
  assert.equal(
    (await claimTelephonyCall(service, key, { leaseSeconds: 1 })).state,
    "processed",
  );
});

test("a released claim is claimable again, so a failed attempt is not lost", async () => {
  const key = `${prefix}release`;
  assert.equal((await claimTelephonyCall(service, key)).state, "new");
  assert.deepEqual(await releaseTelephonyCall(service, key), { ok: true });
  assert.equal((await claimTelephonyCall(service, key)).state, "new");
});

test("releasing a completed call does not make it claimable again", async () => {
  const key = `${prefix}release-done`;
  await claimTelephonyCall(service, key);
  await completeTelephonyCall(service, key);
  await releaseTelephonyCall(service, key);
  assert.equal((await claimTelephonyCall(service, key)).state, "processed");
});

test("different calls do not block each other", async () => {
  assert.equal((await claimTelephonyCall(service, `${prefix}a`)).state, "new");
  assert.equal((await claimTelephonyCall(service, `${prefix}b`)).state, "new");
});

test("a claim whose attempt died expires and can be claimed again", async () => {
  const key = `${prefix}expiry`;
  assert.equal((await claimTelephonyCall(service, key)).state, "new");
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  assert.equal(
    (await claimTelephonyCall(service, key, { leaseSeconds: 1 })).state,
    "new",
  );
});
