import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * SEC-002. The 10 per hour public booking budget is durable: it survives a
 * redeploy and two instances share it. A store failure refuses the booking.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP booking rate-limit gates: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";

mock.module("server-only", () => ({}));

let currentIp = "203.0.113.10";
mock.module("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => {
    const headers = new Headers();
    headers.set("x-real-ip", currentIp);
    return headers;
  },
}));

const { BOOKING_LIMIT, recordBookingAttempt } = await import("@/lib/db/booking-attempts");
const { createBookingAction, leaveQueueAction } = await import("@/app/booking/[slug]/actions");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const created = [];

async function makeTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `booking-rate-${label}-${stamp}`,
      business_name: `Booking rate ${label}`,
      status: "active",
      timezone: "UTC",
      booking_meeting_methods: [{ id: "phone", label: "Phone call", details: "" }],
    })
    .select("id, slug")
    .single();
  assert.equal(error, null, String(error));
  created.push(data.id);
  return data;
}

async function bookingInput(tenant, date) {
  return {
    slug: tenant.slug,
    date,
    start: null,
    name: "Rate Limit Lead",
    phone: "+15555550123",
    email: `booking-rate-${stamp}@example.com`,
    meeting: "phone",
    formStartedAt: new Date(Date.now() - 5000).toISOString(),
    isTest: false,
  };
}

beforeAll(async () => {
  const migration = readFileSync(
    "supabase/migrations/20261210000200_booking_rate_limit.sql",
    "utf8",
  );
  await db.unsafe(migration);
  await db.unsafe(migration);
  await db`delete from public.booking_attempts where tenant_id in (
    select id from public.tenants where slug like ${`booking-rate-${stamp}%`}
  )`;
});

afterAll(async () => {
  await db`delete from public.request_attempts
    where scope = 'public-booking-submit' and key like '198.18.12.%'`;
  if (created.length > 0) {
    await service.from("booking_attempts").delete().in("tenant_id", created);
    await service.from("appointments").delete().in("tenant_id", created);
    await service.from("contacts").delete().in("tenant_id", created);
    await service.from("tenants").delete().in("id", created);
  }
  await db.close();
});

test("the durable counter allows ten attempts and refuses the eleventh", async () => {
  const tenant = await makeTenant("limit");
  for (let index = 0; index < BOOKING_LIMIT; index += 1) {
    const attempt = await recordBookingAttempt("198.18.10.1", tenant.id);
    assert.equal(attempt.ok, true, attempt.ok ? "" : attempt.error.message);
    assert.equal(attempt.data.allowed, true, `attempt ${index + 1} fits the budget`);
  }

  const refused = await recordBookingAttempt("198.18.10.1", tenant.id);
  assert.equal(refused.ok, true);
  assert.equal(refused.data.allowed, false);
  assert.equal(refused.data.count, BOOKING_LIMIT);
});

test("twenty simultaneous attempts take exactly ten, as two instances would", async () => {
  const tenant = await makeTenant("race");
  const results = await Promise.all(
    Array.from({ length: 20 }, () => recordBookingAttempt("198.18.11.1", tenant.id)),
  );

  const allowed = results.filter((result) => result.ok && result.data.allowed);
  assert.equal(allowed.length, BOOKING_LIMIT);

  const rows = await db`select count(*)::int as count from public.booking_attempts
    where tenant_id = ${tenant.id} and ip = '198.18.11.1'`;
  assert.equal(rows[0].count, BOOKING_LIMIT, "a refusal writes no row");
});

test("a booking whose budget is already spent is refused and writes no contact", async () => {
  const tenant = await makeTenant("action");
  for (let index = 0; index < BOOKING_LIMIT; index += 1) {
    const seeded = await recordBookingAttempt("198.18.12.1", tenant.id);
    assert.equal(seeded.data.allowed, true);
  }

  currentIp = "198.18.12.1";
  const result = await createBookingAction(await bookingInput(tenant, "2027-03-01"));

  assert.equal(result.error, "Too many booking attempts. Try again in an hour.");
  const contacts = await service.from("contacts").select("id").eq("tenant_id", tenant.id);
  assert.equal(contacts.data?.length, 0, "a refused booking creates no contact");
  const appointments = await service.from("appointments").select("id").eq("tenant_id", tenant.id);
  assert.equal(appointments.data?.length, 0, "a refused booking creates no appointment");
});

test("leave-queue calls over the burst limit refuse and leave the queue row alone", async () => {
  const tenant = await makeTenant("leave");
  const date = "2027-03-01";
  const start = `${date}T09:00:00.000Z`;
  const leaveToken = `leave-row-${stamp}`;
  const blockedToken = `blocked-row-${stamp}`;
  const input = (token) => ({ slug: tenant.slug, date, start, token });

  const seeded = await service.from("booking_presence").insert({
    tenant_id: tenant.id,
    booking_date: date,
    slot_hour: 9,
    visitor_token: leaveToken,
    status: "waiting",
  });
  assert.equal(seeded.error, null, String(seeded.error));

  currentIp = "198.18.13.1";
  const left = await leaveQueueAction(input(leaveToken));
  assert.equal(left.error, null, "the first leave call works");
  const gone = await service
    .from("booking_presence")
    .select("id")
    .eq("tenant_id", tenant.id)
    .eq("visitor_token", leaveToken);
  assert.equal(gone.data?.length, 0, "the normal leave removes its row");

  for (let index = 0; index < 9; index += 1) {
    const dummy = await leaveQueueAction(input(`dummy-row-${stamp}-${index}`));
    assert.equal(dummy.error, null, "the remaining allowance is used");
  }

  const blocked = await service.from("booking_presence").insert({
    tenant_id: tenant.id,
    booking_date: date,
    slot_hour: 9,
    visitor_token: blockedToken,
    status: "waiting",
  });
  assert.equal(blocked.error, null, String(blocked.error));

  const refused = await leaveQueueAction(input(blockedToken));
  assert.equal(refused.error, "Too many queue requests. Try again in a minute.");
  assert.equal(refused.state, null);

  const row = await service
    .from("booking_presence")
    .select("status")
    .eq("tenant_id", tenant.id)
    .eq("visitor_token", blockedToken);
  assert.equal(row.data?.length, 1, "the refused leave writes nothing");
  assert.equal(row.data?.[0]?.status, "waiting");
});
