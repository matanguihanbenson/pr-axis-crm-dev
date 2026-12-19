import { afterAll, beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * Booking review guards: test bookings write no lead and fire no workflow or
 * automation, and the booking/move functions enforce the saved hours, days
 * off, notice and buffer under a lock.
 */

mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "203.0.113.77" }),
  cookies: async () => ({ getAll: () => [], set: () => {} }),
}));
const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...sessionModule,
  isSignedInAdmin: async () => true,
}));

let bookingTriggerCalls = 0;
const triggerModule = await import("@/lib/n8n/triggers");
mock.module("@/lib/n8n/triggers", () => ({
  ...triggerModule,
  triggerBookingCreated: async () => {
    bookingTriggerCalls += 1;
    return { ok: true };
  },
}));

let automationCalls = [];
const hooksModule = await import("@/lib/automations-hooks");
const realFireAutomationTrigger = hooksModule.fireAutomationTrigger;
mock.module("@/lib/automations-hooks", () => ({
  ...hooksModule,
  fireAutomationTrigger: async (input) => {
    automationCalls.push(input.triggerType);
    return realFireAutomationTrigger(input);
  },
}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP booking rule guards test: Supabase environment is not set.");
  process.exit(0);
}

const { createPublicBooking } = await import("@/lib/db/booking");
const { createAutomation } = await import("@/lib/db/automations");
const { createBookingAction } = await import("@/app/booking/[slug]/actions");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const created = [];
let sequence = 0;

const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

function futureDate(days = 5) {
  return new Date(Date.now() + days * 24 * 60 * 60_000).toISOString().slice(0, 10);
}

function utcAt(date, time) {
  return `${date}T${time}:00.000Z`;
}

function nextWeekday(weekday, minDays = 3) {
  const date = new Date(Date.now() + minDays * 24 * 60 * 60_000);
  while (date.getUTCDay() !== weekday) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

async function makeTenant(label, overrides = {}) {
  const slug = `booking-guard-${label}-${stamp}-${++sequence}`;
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug,
      business_name: `Booking Guard ${label}`,
      status: "active",
      timezone: "UTC",
      currency_code: "USD",
      business_hours: OPEN_ALL_WEEK,
      booking_slot_minutes: 30,
      booking_max_per_hour: 1,
      booking_max_per_day: null,
      booking_buffer_minutes: 30,
      booking_min_notice_minutes: 30,
      booking_availability: null,
      booking_days_off: [],
      booking_meeting_methods: [{ id: "phone", label: "Phone call", details: "" }],
      booking_link_active: true,
      ...overrides,
    })
    .select("id, slug, booking_token")
    .single();
  assert.equal(error, null, String(error));
  created.push(data);

  const { error: moduleError } = await service.from("tenant_modules").upsert(
    {
      tenant_id: data.id,
      module_id: "booking_page",
      enabled: true,
      enabled_at: new Date().toISOString(),
    },
    { onConflict: "tenant_id,module_id" },
  );
  assert.equal(moduleError, null, String(moduleError));
  return data;
}

function bookingInput(tenant, overrides = {}) {
  const n = ++sequence;
  const date = overrides.date ?? futureDate(5);
  return {
    slug: tenant.booking_token,
    date,
    start: overrides.start ?? utcAt(date, "10:00"),
    name: `Booking Guard Customer ${n}`,
    phone: `+1555${String(stamp).slice(-5)}${String(n).padStart(4, "0")}`.slice(0, 20),
    email: `booking-guard-${stamp}-${n}@example.com`,
    meeting: "phone",
    notes: "",
    serviceId: null,
    formStartedAt: new Date(Date.now() - 5000).toISOString(),
    isTest: false,
    token: `booking-guard-visitor-${stamp}-${n}`,
    website: "",
    ...overrides,
  };
}

function publicBooking(tenant, overrides = {}) {
  const n = ++sequence;
  const date = overrides.bookingDate ?? futureDate(5);
  return {
    tenantId: tenant.id,
    name: `Booking Guard Customer ${n}`,
    phone: `+1555${String(stamp).slice(-5)}${String(n).padStart(4, "0")}`.slice(0, 20),
    email: `booking-guard-${stamp}-${n}@example.com`,
    startsAt: overrides.startsAt ?? utcAt(date, "10:00"),
    bookingDate: date,
    slotMinutes: 30,
    isTest: false,
    meetingMethod: { id: "phone", label: "Phone call", details: "" },
    token: `booking-guard-visitor-${stamp}-${n}`,
    notes: null,
    serviceId: null,
    ...overrides,
  };
}

beforeEach(() => {
  bookingTriggerCalls = 0;
  automationCalls = [];
});

afterAll(async () => {
  await service
    .from("request_attempts")
    .delete()
    .eq("scope", "public-booking-submit")
    .eq("key", "203.0.113.77");
  mock.module("@/lib/auth/session", () => sessionModule);
  mock.module("@/lib/n8n/triggers", () => triggerModule);
  mock.module("@/lib/automations-hooks", () => hooksModule);
  for (const tenant of created) {
    await service.from("appointments").delete().eq("tenant_id", tenant.id);
    await service.from("contacts").delete().eq("tenant_id", tenant.id);
    await service.from("services").delete().eq("tenant_id", tenant.id);
    await service.from("booking_attempts").delete().eq("tenant_id", tenant.id);
    await service.from("booking_presence").delete().eq("tenant_id", tenant.id);
    await service.from("automation_runs").delete().eq("tenant_id", tenant.id);
    await service.from("automations").delete().eq("tenant_id", tenant.id);
    await service.from("tenant_modules").delete().eq("tenant_id", tenant.id);
    await service.from("tenants").delete().eq("id", tenant.id);
  }
});

test("a signed-in admin test booking writes no lead and fires no workflow or automation", async () => {
  const tenant = await makeTenant("testmode");
  for (const [name, triggerType] of [
    ["New lead", "new_lead"],
    ["Booking confirmed", "booking_created"],
  ]) {
    const auto = await createAutomation(service, tenant.id, {
      name,
      triggerType,
      delayMinutes: 0,
      steps: [{ action: "add_note", text: `${name} note` }],
    });
    assert.equal(auto.ok, true, JSON.stringify(auto));
  }

  const date = futureDate(5);
  const result = await createBookingAction(
    bookingInput(tenant, { date, start: utcAt(date, "10:00"), isTest: true }),
  );
  assert.equal(result.error, null, String(result.error));

  const { data: visits, error } = await service
    .from("appointments")
    .select("id, is_test, contact_id")
    .eq("tenant_id", tenant.id);
  assert.equal(error, null, String(error));
  assert.equal(visits.length, 1);
  assert.equal(visits[0].is_test, true);
  assert.equal(visits[0].contact_id, null);

  const { count: contacts } = await service
    .from("contacts")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenant.id);
  assert.equal(contacts ?? 0, 0, "a test booking creates no contact");

  const { count: runs } = await service
    .from("automation_runs")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenant.id);
  assert.equal(runs ?? 0, 0, "a test booking starts no automation");
  assert.equal(bookingTriggerCalls, 0, "a test booking calls no n8n workflow");
  assert.deepEqual(automationCalls, [], "a test booking fires no automation trigger");
});

test("a test booking written through the booking function also creates no lead", async () => {
  const tenant = await makeTenant("testdirect");
  const auto = await createAutomation(service, tenant.id, {
    name: "New lead",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "New lead note" }],
  });
  assert.equal(auto.ok, true, JSON.stringify(auto));

  const date = futureDate(5);
  const result = await createPublicBooking(
    publicBooking(tenant, { bookingDate: date, startsAt: utcAt(date, "10:00"), isTest: true }),
  );
  assert.equal(result.ok, true, String(result.error));
  assert.equal(result.ok ? result.data.contactId : null, null);

  const { count: contacts } = await service
    .from("contacts")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenant.id);
  assert.equal(contacts ?? 0, 0);
  const { count: runs } = await service
    .from("automation_runs")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenant.id);
  assert.equal(runs ?? 0, 0);
  assert.deepEqual(automationCalls, []);
});

test("a concurrent second booking inside the buffer is refused", async () => {
  const tenant = await makeTenant("buffer", { booking_buffer_minutes: 30 });
  const date = futureDate(6);
  const [first, second] = await Promise.all([
    createPublicBooking(publicBooking(tenant, { bookingDate: date, startsAt: utcAt(date, "10:00") })),
    createPublicBooking(publicBooking(tenant, { bookingDate: date, startsAt: utcAt(date, "10:30") })),
  ]);

  const results = [first, second];
  assert.equal(results.filter((result) => result.ok).length, 1);
  const refused = results.find((result) => !result.ok);
  assert.ok(refused && !refused.ok);
  assert.equal(refused.error.detail.reason, "slot_taken");

  const { data: visits, error } = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenant.id);
  assert.equal(error, null, String(error));
  assert.equal(visits.length, 1);
}, 90_000);

test("availability, days off and minimum notice are enforced inside the booking function", async () => {
  const dayOff = nextWeekday(1);
  const tenant = await makeTenant("rules", {
    booking_availability: { monday: { open: "09:00", close: "17:00" } },
    booking_days_off: [{ date: dayOff, note: "Closed" }],
    booking_min_notice_minutes: 1440,
    booking_buffer_minutes: 0,
  });

  const tuesday = nextWeekday(2);
  const unavailable = await createPublicBooking(
    publicBooking(tenant, {
      bookingDate: tuesday,
      startsAt: utcAt(tuesday, "10:00"),
    }),
  );
  assert.equal(unavailable.ok, false);
  assert.equal(unavailable.ok ? null : unavailable.error.detail.reason, "slot_taken");

  const onDayOff = await createPublicBooking(
    publicBooking(tenant, {
      bookingDate: dayOff,
      startsAt: utcAt(dayOff, "10:00"),
    }),
  );
  assert.equal(onDayOff.ok, false);
  assert.equal(onDayOff.ok ? null : onDayOff.error.detail.reason, "slot_taken");

  const openMonday = addDays(dayOff, 7);
  const allowed = await createPublicBooking(
    publicBooking(tenant, {
      bookingDate: openMonday,
      startsAt: utcAt(openMonday, "10:00"),
    }),
  );
  assert.equal(allowed.ok, true, String(allowed.error));

  const noticeTenant = await makeTenant("notice", { booking_min_notice_minutes: 10080 });
  const soon = futureDate(3);
  const tooSoon = await createPublicBooking(
    publicBooking(noticeTenant, { bookingDate: soon, startsAt: utcAt(soon, "10:00") }),
  );
  assert.equal(tooSoon.ok, false);
  assert.equal(tooSoon.ok ? null : tooSoon.error.detail.reason, "slot_taken");
});

test("moving a visit into another visit's buffer is refused by the move function", async () => {
  const tenant = await makeTenant("move", { booking_buffer_minutes: 30 });
  const date = futureDate(6);

  const first = await createPublicBooking(
    publicBooking(tenant, { bookingDate: date, startsAt: utcAt(date, "10:00") }),
  );
  assert.equal(first.ok, true, String(first.error));
  const second = await createPublicBooking(
    publicBooking(tenant, { bookingDate: date, startsAt: utcAt(date, "11:30") }),
  );
  assert.equal(second.ok, true, String(second.error));
  assert.ok(first.ok && second.ok);

  const { error } = await service.rpc("move_capacity_booking", {
    p_appointment_id: second.data.appointmentId,
    p_tenant_id: tenant.id,
    p_starts_at: utcAt(date, "10:30"),
    p_ends_at: utcAt(date, "11:00"),
  });
  assert.ok(error, "the move inside the buffer must be refused");
  assert.match(String(error.message), /CRM_BOOKING_RULE_VIOLATION/);

  const { data: row } = await service
    .from("appointments")
    .select("starts_at")
    .eq("id", second.data.appointmentId)
    .single();
  assert.equal(new Date(row.starts_at).toISOString(), utcAt(date, "11:30"));
});
