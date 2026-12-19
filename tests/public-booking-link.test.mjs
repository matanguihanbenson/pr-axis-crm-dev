import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * Public booking link. The token link, service picker, booked visit, double
 * booking refusal, past time refusal, inactive line, spam guard and tenant
 * scope all run against the hosted dev database.
 */

mock.module("server-only", () => ({}));
let currentIp = "203.0.113.50";
mock.module("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": currentIp }),
  cookies: async () => ({ getAll: () => [], set: () => {} }),
}));
const triggerModule = await import("@/lib/n8n/triggers");
mock.module("@/lib/n8n/triggers", () => ({
  ...triggerModule,
  triggerBookingCreated: async () => ({ ok: true }),
}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP public booking link test: Supabase environment is not set.");
  process.exit(0);
}

const {
  createPublicBooking,
  listPublicBookingServices,
  resolvePublicBookingLink,
  getPublicBookingTenant,
} = await import("@/lib/db/booking");
const {
  BOOKING_FORM_TOO_FAST,
  BOOKING_LINK_INACTIVE,
  BOOKING_SERVICE_UNAVAILABLE,
  BOOKING_SLOT_TAKEN,
} = await import("@/lib/booking-link");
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
  const date = new Date(Date.now() + days * 24 * 60 * 60_000);
  return date.toISOString().slice(0, 10);
}

function utcAt(date, time) {
  return `${date}T${time}:00.000Z`;
}

async function makeTenant(label, { inactive = false } = {}) {
  const slug = `public-link-${label}-${stamp}-${++sequence}`;
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug,
      business_name: `Public Link ${label}`,
      status: "active",
      timezone: "UTC",
      currency_code: "USD",
      business_hours: OPEN_ALL_WEEK,
      booking_slot_minutes: 30,
      booking_max_per_hour: 1,
      booking_max_per_day: null,
      booking_meeting_methods: [{ id: "phone", label: "Phone call", details: "" }],
      booking_link_active: !inactive,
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

async function makeService(tenantId, name, priceCents = 4500) {
  const { data, error } = await service
    .from("services")
    .insert({
      tenant_id: tenantId,
      name,
      price_cents: priceCents,
      length_minutes: 60,
      is_active: true,
    })
    .select("id, name")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

function bookingInput(tenant, serviceId, overrides = {}) {
  const n = ++sequence;
  const date = overrides.date ?? futureDate();
  const start = overrides.start ?? utcAt(date, "10:00");
  return {
    slug: tenant.booking_token,
    date,
    start,
    name: `Public Customer ${n}`,
    phone: `+1555${String(stamp).slice(-5)}${String(n).padStart(4, "0")}`.slice(0, 20),
    email: `public-link-${stamp}-${n}@example.com`,
    meeting: "phone",
    notes: "",
    serviceId,
    formStartedAt: new Date(Date.now() - 5000).toISOString(),
    isTest: false,
    token: `public-visitor-${stamp}-${n}`,
    website: "",
    ...overrides,
  };
}

async function cleanAbuseAttempts() {
  if (!url || !serviceKey) return;
  await service
    .from("request_attempts")
    .delete()
    .eq("scope", "public-booking-submit")
    .eq("key", currentIp);
}

beforeAll(cleanAbuseAttempts);

afterAll(async () => {
  await cleanAbuseAttempts();
  for (const tenant of created) {
    await service.from("appointments").delete().eq("tenant_id", tenant.id);
    await service.from("contacts").delete().eq("tenant_id", tenant.id);
    await service.from("services").delete().eq("tenant_id", tenant.id);
    await service.from("booking_attempts").delete().eq("tenant_id", tenant.id);
    await service.from("booking_presence").delete().eq("tenant_id", tenant.id);
    await service.from("tenant_modules").delete().eq("tenant_id", tenant.id);
    await service.from("tenants").delete().eq("id", tenant.id);
  }
});

test("the token link resolves, saves the service and snapshots its price", async () => {
  const tenant = await makeTenant("create");
  const serviceRow = await makeService(tenant.id, "Consultation", 4500);
  assert.match(tenant.booking_token, /^[a-f0-9]{64}$/);

  const byToken = await resolvePublicBookingLink(tenant.booking_token);
  assert.equal(byToken.ok, true);
  assert.equal(byToken.ok ? byToken.data.state : null, "ok");
  assert.equal(byToken.ok && byToken.data.state === "ok" ? byToken.data.tenant.id : null, tenant.id);

  const bySlug = await resolvePublicBookingLink(tenant.slug);
  assert.equal(bySlug.ok && bySlug.data.state === "ok" ? bySlug.data.tenant.id : null, tenant.id);

  const services = await listPublicBookingServices(tenant.id);
  assert.deepEqual(
    services.ok ? services.data : [],
    [{ id: serviceRow.id, name: "Consultation", priceCents: 4500 }],
  );

  const date = futureDate();
  const start = utcAt(date, "10:00");
  const input = bookingInput(tenant, serviceRow.id, { date, start });
  const result = await createBookingAction(input);
  assert.equal(result.error, null, String(result.error));
  assert.ok(result.when);

  const { data: visits, error } = await service
    .from("appointments")
    .select("id, title, service_id, price_cents, contact_id")
    .eq("tenant_id", tenant.id)
    .eq("starts_at", start);
  assert.equal(error, null, String(error));
  assert.equal(visits.length, 1);
  assert.equal(visits[0].service_id, serviceRow.id);
  assert.equal(visits[0].price_cents, 4500);
  assert.equal(visits[0].title, "Consultation");

  const { data: contacts } = await service
    .from("contacts")
    .select("id, email")
    .eq("tenant_id", tenant.id)
    .eq("id", visits[0].contact_id);
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].email, input.email);
});

test("a second request for the same slot is refused with the plain line", async () => {
  const tenant = await makeTenant("double");
  const serviceRow = await makeService(tenant.id, "Site check", 3000);
  const date = futureDate(6);
  const start = utcAt(date, "11:00");

  const first = await createBookingAction(bookingInput(tenant, serviceRow.id, { date, start }));
  assert.equal(first.error, null, String(first.error));

  const second = await createBookingAction(bookingInput(tenant, serviceRow.id, { date, start }));
  assert.equal(second.error, BOOKING_SLOT_TAKEN);
  assert.equal(second.when, null);

  const { data: visits } = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenant.id)
    .eq("starts_at", start);
  assert.equal(visits.length, 1, "one slot keeps one visit");
});

test("a past time is refused and writes no visit", async () => {
  const tenant = await makeTenant("past");
  const serviceRow = await makeService(tenant.id, "Past check", 2000);
  const past = new Date(Date.now() - 2 * 24 * 60 * 60_000).toISOString().slice(0, 10);
  const input = bookingInput(tenant, serviceRow.id, {
    date: past,
    start: utcAt(past, "10:00"),
  });

  const result = await createBookingAction(input);
  assert.ok(result.error);
  assert.match(String(result.error), /no longer available/);

  const { data: visits } = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenant.id)
    .eq("starts_at", utcAt(past, "10:00"));
  assert.equal(visits.length, 0);
});

test("turning the link off shows the exact inactive line and refuses writes", async () => {
  const tenant = await makeTenant("inactive");
  await makeService(tenant.id, "Inactive check", 2500);
  await service.from("tenants").update({ booking_link_active: false }).eq("id", tenant.id);

  const resolved = await resolvePublicBookingLink(tenant.booking_token);
  assert.equal(resolved.ok && resolved.data.state, "inactive");
  const legacy = await resolvePublicBookingLink(tenant.slug);
  assert.equal(legacy.ok && legacy.data.state, "inactive");
  assert.equal((await getPublicBookingTenant(tenant.booking_token)).data, null);

  const date = futureDate();
  const result = await createBookingAction(
    bookingInput(tenant, "00000000-0000-0000-0000-000000000000", {
      date,
      start: utcAt(date, "10:00"),
    }),
  );
  assert.equal(result.error, BOOKING_LINK_INACTIVE);
  assert.equal(BOOKING_LINK_INACTIVE, "This booking link is not active.");

  const { data: visits } = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenant.id);
  assert.equal(visits.length, 0);
});

test("the honeypot and the time-to-submit guard both refuse without a write", async () => {
  const tenant = await makeTenant("spam");
  const serviceRow = await makeService(tenant.id, "Spam check", 3500);
  const date = futureDate();

  const honeypot = await createBookingAction(
    bookingInput(tenant, serviceRow.id, {
      date,
      start: utcAt(date, "10:00"),
      website: "https://spam.example",
    }),
  );
  assert.equal(honeypot.error, null);
  assert.equal(honeypot.when, null);

  const tooFast = await createBookingAction(
    bookingInput(tenant, serviceRow.id, {
      date,
      start: utcAt(date, "10:30"),
      formStartedAt: new Date().toISOString(),
    }),
  );
  assert.equal(tooFast.error, BOOKING_FORM_TOO_FAST);
  assert.equal(tooFast.when, null);

  const stale = await createBookingAction(
    bookingInput(tenant, serviceRow.id, {
      date,
      start: utcAt(date, "11:00"),
      formStartedAt: new Date(Date.now() - 25 * 60 * 60_000).toISOString(),
    }),
  );
  assert.equal(stale.error, BOOKING_FORM_TOO_FAST);

  const { data: visits } = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenant.id);
  assert.equal(visits.length, 0);
  const { data: contacts } = await service
    .from("contacts")
    .select("id")
    .eq("tenant_id", tenant.id);
  assert.equal(contacts.length, 0);
});

test("another business's service cannot be booked or listed through this link", async () => {
  const tenantA = await makeTenant("scope-a");
  const tenantB = await makeTenant("scope-b");
  const serviceA = await makeService(tenantA.id, "A service", 5100);
  const serviceB = await makeService(tenantB.id, "B service", 6200);

  const listedA = await listPublicBookingServices(tenantA.id);
  assert.deepEqual(
    listedA.ok ? listedA.data.map((row) => row.id) : [],
    [serviceA.id],
    "only the business's own active service is listed",
  );
  assert.ok(listedA.ok && !listedA.data.some((row) => row.id === serviceB.id));

  const date = futureDate();
  const start = utcAt(date, "10:00");
  const viaAction = await createBookingAction(bookingInput(tenantA, serviceB.id, { date, start }));
  assert.equal(viaAction.error, BOOKING_SERVICE_UNAVAILABLE);

  const direct = await createPublicBooking({
    tenantId: tenantA.id,
    name: "Cross Tenant",
    phone: `+1555${String(stamp).slice(-7)}91`,
    email: `cross-${stamp}@example.com`,
    startsAt: start,
    bookingDate: date,
    slotMinutes: 30,
    isTest: false,
    meetingMethod: { id: "phone", label: "Phone call", details: "" },
    serviceId: serviceB.id,
  });
  assert.equal(direct.ok, false);
  assert.equal(direct.ok ? null : direct.error.detail.reason, "service_unavailable");

  const { data: aVisits } = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenantA.id);
  const { data: bVisits } = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenantB.id);
  assert.equal(aVisits.length, 0);
  assert.equal(bVisits.length, 0);
});
