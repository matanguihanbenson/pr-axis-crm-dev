import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

mock.module("server-only", () => ({}));

let bookingActionAddress = "203.0.113.10";
mock.module("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": bookingActionAddress }),
  cookies: async () => ({ getAll: () => [], set: () => {} }),
}));
mock.module("@/lib/n8n/triggers", () => ({
  triggerBookingCreated: async () => ({ ok: true }),
}));

/**
 * Phase 3 gates. Runs against the dev database with real anon sessions, so the
 * reads and writes go through RLS exactly as the client app's do.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP core CRM gates: Supabase environment is not set.");
  process.exit(0);
}

const { findContactId, getContactTimeline, listContacts, setContactDeleted, updateContact } =
  await import("@/lib/db/contacts");
const { listStages, moveContactToStage, createStage } = await import("@/lib/db/pipeline");
const { getDashboardSnapshot } = await import("@/lib/db/dashboard");
const {
  createPublicBooking,
  getPublicBookingTenant,
  listActiveBookings,
} = await import("@/lib/db/booking");
const { createOutboundMessage, listMessagesForContact, markMessageResult } =
  await import("@/lib/db/messages");
const { BOOKING_PAGE_SIZE, countAppointments, listAppointments } = await import(
  "@/lib/db/appointments",
);
const { bookingSettingsFrom, buildBookingDays, fullDayMessage, fullHourMessage } =
  await import("@/lib/booking");
const { enterBookingQueue, readBookingQueueState, leaveBookingQueue } =
  await import("@/lib/db/booking-queue");
const { createBookingAction } = await import("@/app/booking/[slug]/actions");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });

// audit_log has no PostgREST grant for the service role, which is the point of
// an append-only log, so its fixture rows are removed with the database
// connection instead of the client.
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const password = `Core-${stamp}`;
const tenants = [];
const users = [];
let tenantA;
let tenantB;
let clientA;
let clientB;

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Core QA ${label}`,
      slug: `core-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}${label === "a" ? "1" : label === "b" ? "2" : "3"}`,
      timezone: "UTC",
      a2p_status: "not_required",
      booking_meeting_methods: [{ id: "phone", label: "Phone call", details: "" }],
    })
    .select("id, slug, business_name")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);

  const { error: moduleError } = await service.from("tenant_modules").upsert(
    ["core_crm", "appointment", "booking_page", "instant_reply"].map((moduleId) => ({
      tenant_id: data.id,
      module_id: moduleId,
      enabled: true,
      enabled_at: new Date().toISOString(),
    })),
    { onConflict: "tenant_id,module_id" },
  );
  assert.equal(moduleError, null, String(moduleError));
  return data;
}

async function createOwner(tenantId, label) {
  const email = `core-${stamp}-${label}@example.com`;
  const created = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  users.push(created.data.user.id);
  // The client policies read profiles, so the session is only scoped once the
  // profile row points at the tenant.
  // Tenant scoping reads a usable membership, so the membership exists before
  // the profile can point at it as active.
  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));
  const profile = await service.from("profiles").upsert({
    id: created.data.user.id,
    tenant_id: tenantId,
    active_tenant_id: tenantId,
    email,
    full_name: `Core QA ${label}`,
    role: "client_admin",
  });
  assert.equal(profile.error, null, String(profile.error));
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  assert.equal(signedIn.error, null, String(signedIn.error));
  return client;
}

async function addContact(tenantId, overrides = {}) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: "Casey Caller",
      phone: `+1555${String(stamp).slice(-6)}77`,
      source: "manual",
      ...overrides,
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

afterAll(async () => {
  await db`delete from public.request_attempts
    where scope = 'public-booking-submit'
      and key in ('203.0.113.10', '203.0.113.21', '203.0.113.22', '203.0.113.23', '203.0.113.31')`;
  for (const tenantId of tenants) {
    // audit_log is the one row a tenant delete would keep, with no tenant to
    // find it by; everything else cascades and profiles nulls its own pointers.
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    const { error } = await service.from("tenants").delete().eq("id", tenantId);
    assert.equal(error, null, String(error));
  }
  for (const userId of users) await service.auth.admin.deleteUser(userId);
  await db.close();
});

// The slot race tests book at any clock time, so the fixture business is open
// all week and all day. Other tests set their own hours when they need them.
const OPEN_ANY_HOUR = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "00:00", close: "23:59" },
  ]),
);

beforeAll(async () => {
  tenantA = await createTenant("a");
  tenantB = await createTenant("b");
  await service
    .from("tenants")
    .update({ business_hours: OPEN_ANY_HOUR, timezone: "UTC" })
    .eq("id", tenantA.id);
  clientA = await createOwner(tenantA.id, "owner-a");
  clientB = await createOwner(tenantB.id, "owner-b");
});

test("a contact can be created, searched, filtered, edited, deleted and restored", async () => {
  const contact = await addContact(tenantA.id, {
    name: "Casey Caller",
    phone: `+1555${String(stamp).slice(-6)}01`,
    email: `casey-${stamp}@example.com`,
  });

  const byName = await listContacts(clientA, tenantA.id, { search: "Casey" });
  assert.equal(byName.ok, true, String(byName.error));
  assert.equal(byName.data.length, 1);

  const byPhone = await listContacts(clientA, tenantA.id, { search: "01" });
  assert.equal(byPhone.ok, true);
  assert.ok(byPhone.data.some((row) => row.id === contact.id));

  const updated = await updateContact(clientA, tenantA.id, contact.id, { name: "Casey Updated" });
  assert.equal(updated.ok, true, String(updated.error));
  assert.equal(updated.data.name, "Casey Updated");

  const duplicate = await findContactId(clientA, tenantA.id, "phone", contact.phone);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.data, contact.id, "the same phone matches the existing contact");

  const deleted = await setContactDeleted(clientA, tenantA.id, contact.id, true);
  assert.equal(deleted.ok, true, String(deleted.error));

  const afterDelete = await listContacts(clientA, tenantA.id, { search: "Casey" });
  assert.equal(afterDelete.data.length, 0, "a deleted contact leaves the list");
  const gone = await findContactId(clientA, tenantA.id, "phone", contact.phone);
  assert.equal(gone.data, null, "a deleted contact is not matched as a duplicate");

  const restored = await setContactDeleted(clientA, tenantA.id, contact.id, false);
  assert.equal(restored.ok, true, String(restored.error));
  const afterRestore = await listContacts(clientA, tenantA.id, { search: "Casey" });
  assert.equal(afterRestore.data.length, 1);
});

test("the contact timeline merges messages, bookings and runs in time order", async () => {
  const contact = await addContact(tenantA.id, {
    phone: `+1555${String(stamp).slice(-6)}02`,
    name: "Timeline Tester",
  });
  const base = Date.now();
  const message = await service.from("messages").insert({
    tenant_id: tenantA.id,
    contact_id: contact.id,
    channel: "sms",
    direction: "outbound",
    body: "We missed your call.",
    status: "sent",
    sent_at: new Date(base).toISOString(),
  });
  assert.equal(message.error, null, String(message.error));
  const appointment = await service.from("appointments").insert({
    tenant_id: tenantA.id,
    contact_id: contact.id,
    title: "Booking: Timeline Tester",
    starts_at: new Date(base + 60_000).toISOString(),
    ends_at: new Date(base + 120_000).toISOString(),
    status: "booked",
  });
  assert.equal(appointment.error, null, String(appointment.error));
  const run = await service.from("workflow_runs").insert({
    tenant_id: tenantA.id,
    contact_id: contact.id,
    workflow: "pr-axis-missed-call",
    event: "missed-call",
    status: "ok",
  });
  assert.equal(run.error, null, String(run.error));

  const timeline = await getContactTimeline(clientA, tenantA.id, contact.id, [
    "core_crm",
    "instant_reply",
    "appointment",
    "missed_call",
  ]);
  assert.equal(timeline.ok, true, String(timeline.error));
  assert.equal(timeline.data.items.length, 3);
  assert.deepEqual(
    timeline.data.items.map((item) => item.kind).sort(),
    ["appointment", "message", "workflow"],
  );
  const times = timeline.data.items.map((item) => new Date(item.at).getTime());
  assert.deepEqual(times, [...times].sort((a, b) => b - a), "the timeline is newest first");
});

test("contact activity pages tied events in both directions across a concurrent insert", async () => {
  const contact = await addContact(tenantA.id, { phone: null });
  const common = { tenant_id: tenantA.id, contact_id: contact.id };
  const ids = Array.from({ length: 42 }, () => crypto.randomUUID()).sort().reverse();
  const at = "2026-12-10T12:00:00.123456Z";
  const fixtures = [
    ["messages", { body: "Contacted", channel: "sms", direction: "outbound", sent_at: at }],
    ["appointments", { title: "Visit", starts_at: at, ends_at: "2026-12-10T13:00:00Z" }],
    ["workflow_runs", { workflow: "pr-axis-missed-call", status: "ok", event: "missed-call", created_at: at }],
  ];
  for (const [table, fields] of fixtures) {
    const { error } = await service.from(table).insert(ids.map(id => ({ ...common, ...fields, id })));
    assert.equal(error, null, error?.message);
  }
  const enabled = ["instant_reply", "appointment", "missed_call"];
  const read = async (cursor, newer = false) => {
    const result = await getContactTimeline(clientA, tenantA.id, contact.id, enabled, cursor, newer);
    assert.equal(result.ok, true, String(result.error));
    return result.data;
  };
  const keys = page => page.items.map(item => item.kind + "-" + item.id);
  const first = await read();
  assert.equal(first.previous, undefined);
  assert.equal(first.items.length, 50);
  const { error } = await service.from("messages").insert({
    ...common, body: "Just arrived", channel: "sms", direction: "inbound", sent_at: "2026-12-10T12:00:00.123457Z",
  });
  assert.equal(error, null, error?.message);
  const second = await read(first.next);
  const third = await read(second.next);
  assert.deepEqual([second.items.length, third.items.length], [50, 26]);
  assert.equal(third.next, undefined);
  const expected = ids.flatMap(id => ["workflow", "message", "appointment"].map(kind => kind + "-" + id));
  assert.deepEqual([...keys(first), ...keys(second), ...keys(third)], expected);
  assert.deepEqual(keys(await read(third.previous, true)), keys(second));
  assert.deepEqual(keys(await read(second.previous, true)), keys(first));
  assert.equal((await read()).items[0].description, "Just arrived");
  const gated = await getContactTimeline(clientA, tenantA.id, contact.id, ["appointment"]);
  assert.equal(gated.ok, true);
  assert.equal(gated.data.items.length, 42);
  assert.ok(gated.data.items.every(item => item.kind === "appointment"));
  // With exactly 50 older events, the last page must have no Next link.
  const edge = second.items[second.items.length - 25];
  const last = await read(edge);
  assert.equal(last.items.length, 50);
  assert.equal(last.next, undefined);
  const otherTenant = await getContactTimeline(clientB, tenantA.id, contact.id, enabled);
  assert.equal(otherTenant.ok, true);
  assert.deepEqual(otherTenant.data.items, []);
});

test("a pipeline move uses this client's own stages and rejects any other", async () => {
  const contact = await addContact(tenantA.id, {
    phone: `+1555${String(stamp).slice(-6)}03`,
    name: "Pipeline Person",
  });
  const stages = await listStages(clientA, tenantA.id);
  assert.equal(stages.ok, true, String(stages.error));
  const target = stages.data[1];

  const moved = await moveContactToStage(clientA, tenantA.id, contact.id, target.name);
  assert.equal(moved.ok, true, String(moved.error));
  const { data: afterMove } = await service
    .from("opportunities")
    .select("id")
    .eq("contact_id", contact.id)
    .eq("stage_id", target.id);
  assert.ok(afterMove.length > 0, "the move puts a card in the target stage");

  const bogus = await moveContactToStage(clientA, tenantA.id, contact.id, "Not A Stage");
  assert.equal(bogus.ok, false);
  assert.equal(bogus.error.code, "CRM_VALIDATION_FAILED");

  assert.equal((await createStage(service, tenantB.id, { name: "B Only", position: 99 })).ok, true);
  const crossTenant = await moveContactToStage(clientA, tenantA.id, contact.id, "B Only");
  assert.equal(crossTenant.ok, false, "another tenant's stage is not this tenant's stage");

  const { data: unchanged } = await service
    .from("opportunities")
    .select("stage_id")
    .eq("contact_id", contact.id);
  assert.ok(
    unchanged.some((row) => row.stage_id !== undefined && row.stage_id !== null),
    "the card keeps a stage after a refused move",
  );
});

test("a public booking creates the contact and refuses a second request for the slot", async () => {
  const tenant = await getPublicBookingTenant(tenantA.slug);
  assert.equal(tenant.ok, true, String(tenant.error));
  assert.equal(tenant.data?.id, tenantA.id);

  const startsAt = new Date(Date.now() + 48 * 60 * 60_000).toISOString();
  const phone = `+1555${String(stamp).slice(-6)}04`;
  const first = await createPublicBooking({
    tenantId: tenantA.id,
    name: "Booking One",
    phone,
    email: `booking-${stamp}@example.com`,
    startsAt,
    isTest: false,
  });
  assert.equal(first.ok, true, first.ok ? "" : String(first.error));

  const second = await createPublicBooking({
    tenantId: tenantA.id,
    name: "Booking One Again",
    phone,
    email: `booking-${stamp}@example.com`,
    startsAt,
    isTest: false,
  });
  assert.equal(second.ok, false);
  assert.equal(second.error.detail.reason, "slot_taken");

  const { data: appointments } = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenantA.id)
    .eq("starts_at", startsAt);
  assert.equal(appointments.length, 1, "one slot holds one booking");
  const { data: contacts } = await service
    .from("contacts")
    .select("id")
    .eq("tenant_id", tenantA.id)
    .eq("phone", phone);
  assert.equal(contacts.length, 1, "the second request reuses the caller's contact");
  assert.equal(first.data.contactId, contacts[0].id);
});

test("two simultaneous bookings for one slot produce one booking", async () => {
  const startsAt = new Date(Date.now() + 72 * 60 * 60_000).toISOString();
  const results = await Promise.all(
    ["Race One", "Race Two"].map((name, index) =>
      createPublicBooking({
        tenantId: tenantA.id,
        name,
        phone: `+1555${String(stamp).slice(-6)}1${index}`,
        email: `race-${stamp}-${index}@example.com`,
        startsAt,
        isTest: false,
      }),
    ),
  );
  assert.equal(results.filter((result) => result.ok).length, 1);
  assert.equal(
    results.filter((result) => !result.ok && result.error.detail.reason === "slot_taken").length,
    1,
  );
  const { data } = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenantA.id)
    .eq("starts_at", startsAt);
  assert.equal(data.length, 1);
});

test("a test booking never holds a slot against a real booking", async () => {
  const startsAt = new Date(Date.now() + 96 * 60 * 60_000).toISOString();
  const testBooking = await createPublicBooking({
    tenantId: tenantA.id,
    name: "Test Mode Booking",
    phone: `+1555${String(stamp).slice(-6)}21`,
    email: `test-slot-${stamp}@example.com`,
    startsAt,
    isTest: true,
  });
  assert.equal(testBooking.ok, true, testBooking.ok ? "" : String(testBooking.error));

  const realBooking = await createPublicBooking({
    tenantId: tenantA.id,
    name: "Real Booking",
    phone: `+1555${String(stamp).slice(-6)}22`,
    email: `real-slot-${stamp}@example.com`,
    startsAt,
    isTest: false,
  });
  assert.equal(realBooking.ok, true, realBooking.ok ? "" : String(realBooking.error));

  const held = await listActiveBookings(tenantA.id, startsAt, startsAt, startsAt.slice(0, 10), startsAt.slice(0, 10));
  assert.equal(held.ok, true, held.ok ? "" : String(held.error));
  assert.deepEqual(
    held.data.starts.map((entry) => new Date(entry).toISOString()),
    [startsAt],
    "only the real booking holds the slot",
  );
});

test("a booking that is no longer live frees its slot", async () => {
  const releases = [
    { label: "cancelled", patch: { status: "cancelled" }, hours: 120, suffix: "31" },
    { label: "no_show", patch: { status: "no_show" }, hours: 144, suffix: "32" },
    {
      label: "deleted",
      patch: { deleted_at: new Date().toISOString() },
      hours: 168,
      suffix: "33",
    },
  ];

  for (const { label, patch, hours, suffix } of releases) {
    const startsAt = new Date(Date.now() + hours * 60 * 60_000).toISOString();
    const first = await createPublicBooking({
      tenantId: tenantA.id,
      name: `First ${label}`,
      phone: `+1555${String(stamp).slice(-6)}${suffix}`,
      email: `release-${suffix}-${stamp}@example.com`,
      startsAt,
      isTest: false,
    });
    assert.equal(first.ok, true, `${label}: ${first.ok ? "" : String(first.error)}`);

    const released = await service
      .from("appointments")
      .update(patch)
      .eq("id", first.data.appointmentId);
    assert.equal(released.error, null, String(released.error));

    const held = await listActiveBookings(tenantA.id, startsAt, startsAt, startsAt.slice(0, 10), startsAt.slice(0, 10));
    assert.equal(held.ok, true, held.ok ? "" : String(held.error));
    assert.deepEqual(held.data.starts, [], `a ${label} booking does not hold the slot`);

    const again = await createPublicBooking({
      tenantId: tenantA.id,
      name: `Rebook ${label}`,
      phone: `+1555${String(stamp).slice(-6)}4${suffix.slice(-1)}`,
      email: `rebook-${suffix}-${stamp}@example.com`,
      startsAt,
      isTest: false,
    });
    assert.equal(again.ok, true, `${label}: ${again.ok ? "" : String(again.error)}`);
  }
});

test("a refused booking does not mark the lead as booked", async () => {
  const startsAt = new Date(Date.now() + 200 * 60 * 60_000).toISOString();
  const holderPhone = `+1555${String(stamp).slice(-6)}71`;
  const holder = await createPublicBooking({
    tenantId: tenantA.id,
    name: "Slot Holder",
    phone: holderPhone,
    email: `holder-${stamp}@example.com`,
    startsAt,
    isTest: false,
  });
  assert.equal(holder.ok, true, holder.ok ? "" : String(holder.error));
  const holderLead = await service
    .from("contacts")
    .select("booked")
    .eq("tenant_id", tenantA.id)
    .eq("phone", holderPhone)
    .single();
  assert.equal(holderLead.data.booked, true, "a booked slot marks the lead as booked");

  const newPhone = `+1555${String(stamp).slice(-6)}72`;
  const refusedNew = await createPublicBooking({
    tenantId: tenantA.id,
    name: "Late Caller",
    phone: newPhone,
    email: `late-${stamp}@example.com`,
    startsAt,
    isTest: false,
  });
  assert.equal(refusedNew.ok, false);
  assert.equal(refusedNew.error.detail.reason, "slot_taken");
  const newLead = await service
    .from("contacts")
    .select("booked")
    .eq("tenant_id", tenantA.id)
    .eq("phone", newPhone);
  assert.equal(newLead.data.length, 1);
  assert.equal(newLead.data[0].booked, false, "a refused booking leaves a new lead unbooked");

  const existingPhone = `+1555${String(stamp).slice(-6)}73`;
  const existing = await addContact(tenantA.id, { phone: existingPhone, name: "Existing Lead" });
  const refusedExisting = await createPublicBooking({
    tenantId: tenantA.id,
    name: "Existing Lead",
    phone: existingPhone,
    email: `existing-${stamp}@example.com`,
    startsAt,
    isTest: false,
  });
  assert.equal(refusedExisting.ok, false);
  assert.equal(refusedExisting.error.detail.reason, "slot_taken");
  const existingLead = await service
    .from("contacts")
    .select("booked")
    .eq("id", existing.id)
    .single();
  assert.equal(
    existingLead.data.booked,
    false,
    "a refused booking leaves an existing lead unbooked",
  );
});

test("a deleted appointment leaves the calendar, the contact history and today's count", async () => {
  const contact = await addContact(tenantA.id, {
    phone: `+1555${String(stamp).slice(-6)}61`,
    name: "Deleted Appointment",
  });
  // Noon today, so the appointment sits inside the dashboard's day window
  // whatever hour the suite runs at.
  const now = new Date();
  const startsAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).toISOString();
  const beforeCount = await (
    await getDashboardSnapshot(clientA, tenantA.id, ["core_crm", "appointment"])
  ).stats;
  assert.equal(beforeCount.ok, true, String(beforeCount.error));
  const created = await service
    .from("appointments")
    .insert({
      tenant_id: tenantA.id,
      contact_id: contact.id,
      title: "Deleted Appointment",
      starts_at: startsAt,
      ends_at: new Date(new Date(startsAt).getTime() + 30 * 60_000).toISOString(),
      status: "booked",
    })
    .select("id")
    .single();
  assert.equal(created.error, null, String(created.error));

  const countedBefore = await (
    await getDashboardSnapshot(clientA, tenantA.id, ["core_crm", "appointment"])
  ).stats;
  assert.equal(countedBefore.ok, true, String(countedBefore.error));
  assert.equal(
    countedBefore.data.bookingsToday,
    beforeCount.data.bookingsToday + 1,
    "a live appointment counts as today's booking",
  );

  const calendarBefore = await listAppointments(clientA, tenantA.id);
  assert.equal(calendarBefore.ok, true, String(calendarBefore.error));
  assert.ok(
    calendarBefore.data.some((row) => row.id === created.data.id),
    "the calendar shows a live appointment",
  );
  const timelineBefore = await getContactTimeline(clientA, tenantA.id, contact.id, [
    "core_crm",
    "appointment",
    "booking_page",
  ]);
  assert.equal(timelineBefore.ok, true, String(timelineBefore.error));
  assert.equal(timelineBefore.data.items.filter((item) => item.kind === "appointment").length, 1);

  const deleted = await service
    .from("appointments")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", created.data.id);
  assert.equal(deleted.error, null, String(deleted.error));

  const countedAfter = await (
    await getDashboardSnapshot(clientA, tenantA.id, ["core_crm", "appointment"])
  ).stats;
  assert.equal(countedAfter.ok, true, String(countedAfter.error));
  assert.equal(
    countedAfter.data.bookingsToday,
    beforeCount.data.bookingsToday,
    "a deleted appointment stops counting as today's booking",
  );

  const calendarAfter = await listAppointments(clientA, tenantA.id);
  assert.equal(
    calendarAfter.data.some((row) => row.id === created.data.id),
    false,
    "a deleted appointment leaves the calendar",
  );
  const timelineAfter = await getContactTimeline(clientA, tenantA.id, contact.id, [
    "core_crm",
    "appointment",
    "booking_page",
  ]);
  assert.equal(timelineAfter.ok, true, String(timelineAfter.error));
  assert.equal(
    timelineAfter.data.items.filter((item) => item.kind === "appointment").length,
    0,
    "a deleted appointment leaves the contact history",
  );
});

test("the booking list applies the status filter before the 50-row page", async () => {
  const tenantPage = await createTenant("p");
  const clientPage = await createOwner(tenantPage.id, "owner-p");
  const contact = await addContact(tenantPage.id, {
    phone: `+1555${String(stamp).slice(-6)}90`,
    name: "Page Tester",
  });

  const statuses = ["booked", "confirmed", "cancelled"];
  const base = Date.now() + 30 * 24 * 60 * 60_000;
  const rows = Array.from({ length: 60 }, (_, index) => {
    const startsAt = new Date(base + index * 60 * 60_000);
    return {
      tenant_id: tenantPage.id,
      contact_id: contact.id,
      title: `Page ${index}`,
      starts_at: startsAt.toISOString(),
      ends_at: new Date(startsAt.getTime() + 30 * 60_000).toISOString(),
      status: index < 55 ? statuses[index % statuses.length] : "completed",
    };
  });
  const inserted = await service.from("appointments").insert(rows).select("id");
  assert.equal(inserted.error, null, String(inserted.error));

  const counted = await countAppointments(clientPage, tenantPage.id, statuses);
  assert.equal(counted.ok, true, counted.ok ? "" : String(counted.error));
  assert.equal(counted.data, 55, "completed appointments are outside the status filter");

  const first = await listAppointments(clientPage, tenantPage.id, undefined, {
    limit: BOOKING_PAGE_SIZE,
    offset: 0,
    statuses,
    newestFirst: true,
  });
  const second = await listAppointments(clientPage, tenantPage.id, undefined, {
    limit: BOOKING_PAGE_SIZE,
    offset: BOOKING_PAGE_SIZE,
    statuses,
    newestFirst: true,
  });
  assert.equal(first.ok, true, first.ok ? "" : String(first.error));
  assert.equal(second.ok, true, second.ok ? "" : String(second.error));
  assert.equal(first.data.length, BOOKING_PAGE_SIZE);
  assert.equal(second.data.length, 5);
  assert.ok(
    [...first.data, ...second.data].every((row) => statuses.includes(row.status)),
    "the status filter applies before the range, not after it",
  );
  assert.equal(
    new Set([...first.data, ...second.data].map((row) => row.id)).size,
    55,
    "the two pages cover every matching row once",
  );
});

test("a booking page exists only with booking_page on for a tenant that is here", async () => {
  await service.from("tenants").update({ status: "offboarded" }).eq("id", tenantB.id);
  assert.equal((await getPublicBookingTenant(tenantB.slug)).data, null);

  await service.from("tenants").update({ status: "active" }).eq("id", tenantB.id);
  await service
    .from("tenant_modules")
    .update({ enabled: false })
    .eq("tenant_id", tenantB.id)
    .eq("module_id", "booking_page");
  assert.equal((await getPublicBookingTenant(tenantB.slug)).data, null, "module off hides the page");

  await service
    .from("tenant_modules")
    .update({ enabled: true })
    .eq("tenant_id", tenantB.id)
    .eq("module_id", "booking_page");
  assert.equal((await getPublicBookingTenant(tenantB.slug)).data?.id, tenantB.id);
});

test("the dashboard counts this tenant's rows and hides an off module's numbers", async () => {
  await addContact(tenantA.id, { phone: `+1555${String(stamp).slice(-6)}05`, name: "Dash One" });
  await addContact(tenantB.id, { phone: `+1555${String(stamp).slice(-6)}06`, name: "Dash Two" });

  const { count: beforeCount } = await service
    .from("contacts")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantA.id);

  const snapshot = await (await getDashboardSnapshot(clientA, tenantA.id, ["core_crm"])).stats;
  assert.equal(snapshot.ok, true, String(snapshot.error));
  assert.equal(snapshot.data.totalContacts, beforeCount, "only tenant A's contacts are counted");
  assert.equal(snapshot.data.bookingsToday, 0, "an off module contributes no numbers");
});

const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

async function setBookingSettings(tenantId, patch) {
  const { error } = await service.from("tenants").update(patch).eq("id", tenantId);
  assert.equal(error, null, String(error));
}

async function setHours(tenantId, hours) {
  await setBookingSettings(tenantId, { business_hours: hours, timezone: "UTC" });
}

function dateAfter(days) {
  return new Date(Date.now() + days * 24 * 60 * 60_000).toISOString().slice(0, 10);
}

function utcAt(date, time) {
  return new Date(`${date}T${time}:00Z`).toISOString();
}

async function capacityDays(tenantId) {
  const from = new Date(Date.now() - 2 * 24 * 60 * 60_000);
  const to = new Date(Date.now() + 17 * 24 * 60 * 60_000);
  const counts = await listActiveBookings(
    tenantId,
    from.toISOString(),
    to.toISOString(),
    from.toISOString().slice(0, 10),
    to.toISOString().slice(0, 10),
  );
  assert.equal(counts.ok, true, String(counts.error));
  const { data: tenant } = await service
    .from("tenants")
    .select("*")
    .eq("id", tenantId)
    .single();
  return buildBookingDays(
    tenant.business_hours,
    tenant.timezone ?? "UTC",
    counts.data,
    bookingSettingsFrom(tenant),
  );
}

async function holdAt(
  tenantId,
  startsAt,
  suffix,
  expiresAt = new Date(Date.now() + 5 * 60_000).toISOString(),
) {
  const token = `hold-${stamp}-${suffix}`;
  const { error } = await service.from("booking_presence").insert({
    tenant_id: tenantId,
    booking_date: startsAt.slice(0, 10),
    slot_hour: new Date(startsAt).getUTCHours(),
    visitor_token: token,
    status: "inside",
    expires_at: expiresAt,
  });
  assert.equal(error, null, String(error));
  return token;
}

function bookWithToken(tenantId, startsAt, suffix, token) {
  return createPublicBooking({
    tenantId,
    name: `Capacity ${suffix}`,
    phone: `+1555${String(stamp).slice(-5)}${String(suffix).padStart(4, "0")}`,
    email: `capacity-${suffix}-${stamp}@example.com`,
    startsAt,
    bookingDate: startsAt ? startsAt.slice(0, 10) : null,
    slotMinutes: 30,
    isTest: false,
    token,
  });
}

async function bookAt(tenantId, startsAt, suffix) {
  const { data: tenant } = await service
    .from("tenants")
    .select("booking_max_per_hour")
    .eq("id", tenantId)
    .single();
  const token =
    startsAt && (tenant.booking_max_per_hour ?? 1) > 1
      ? await holdAt(tenantId, startsAt, suffix)
      : null;
  return bookWithToken(tenantId, startsAt, suffix, token);
}

async function countTimedAppointmentsOn(tenantId, date) {
  const from = new Date(`${date}T00:00:00Z`).toISOString();
  const to = new Date(new Date(`${date}T00:00:00Z`).getTime() + 24 * 60 * 60_000).toISOString();
  const { count, error } = await service
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .gte("starts_at", from)
    .lt("starts_at", to);
  assert.equal(error, null, String(error));
  return count;
}

function bookingActionInput({ date, start, suffix, token = null, notes = undefined }) {
  return {
    slug: tenantB.slug,
    date,
    start,
    name: `Action ${suffix}`,
    phone: `+1555${String(stamp).slice(-6)}${String(suffix).padStart(3, "0")}`,
    email: `action-${suffix}-${stamp}@example.com`,
    meeting: "phone",
    notes,
    serviceId: null,
    formStartedAt: new Date(Date.now() - 5000).toISOString(),
    isTest: false,
    token,
    website: "",
  };
}

async function actionHold(date, start, suffix) {
  const token = `action-hold-${stamp}-${suffix}`;
  const entered = await enterBookingQueue(
    tenantB.id,
    date,
    new Date(start).getUTCHours(),
    token,
  );
  assert.equal(entered.ok, true, String(entered.error));
  assert.equal(entered.data.status, "inside");
  return token;
}

test("booking capacity defaults keep one booking per slot and no daily cap", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, {
    booking_slot_minutes: 30,
    booking_max_per_hour: 1,
    booking_max_per_day: null,
    booking_window_start: null,
    booking_window_end: null,
  });

  const date = dateAfter(8);
  const days = await capacityDays(tenantB.id);
  const day = days.find((entry) => entry.date === date);
  assert.ok(day, "the open day is offered");
  assert.equal(day.remaining, null, "no daily count is shown without a daily limit");
  assert.ok(
    day.slots.some((slot) => slot.start === utcAt(date, "09:00")),
    "9:00 is open",
  );
  assert.ok(
    day.slots.some((slot) => slot.start === utcAt(date, "09:30")),
    "9:30 is open too, which is today's behaviour",
  );

  assert.equal((await bookAt(tenantB.id, utcAt(date, "09:00"), 1)).ok, true);
  const duplicate = await bookAt(tenantB.id, utcAt(date, "09:00"), 2);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.error.detail.reason, "slot_taken", "one booking per slot by default");
  assert.equal((await bookAt(tenantB.id, utcAt(date, "09:30"), 3)).ok, true);
});

test("max per hour ten fills the hour and refuses the eleventh", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: 10, booking_max_per_day: null });

  const date = dateAfter(9);
  for (let index = 1; index <= 10; index += 1) {
    const result = await bookAt(tenantB.id, utcAt(date, "09:00"), 10 + index);
    assert.equal(result.ok, true, result.ok ? "" : String(result.error));
  }

  const eleventh = await bookAt(tenantB.id, utcAt(date, "09:30"), 21);
  assert.equal(eleventh.ok, false);
  assert.equal(eleventh.error.detail.reason, "hour_full");
  assert.equal(fullHourMessage("9:00 AM"), "9:00 AM has reached its limit. Please choose another hour.");
  assert.equal((await bookAt(tenantB.id, utcAt(date, "10:00"), 22)).ok, true, "10am is open");

  const day = (await capacityDays(tenantB.id)).find((entry) => entry.date === date);
  const nine = day.hours.find((entry) => entry.hour === 9);
  assert.equal(nine.remaining, 0);
  assert.equal(nine.full, true);
  assert.equal(day.hours.find((entry) => entry.hour === 10).full, false);
  assert.equal(day.remaining, null, "no daily count without a daily limit");
});

test("a booking keeps the meeting method it was given and older ones stay empty", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: null, booking_max_per_day: null });

  const date = dateAfter(15);
  const meeting = {
    id: "google_meet",
    label: "Google Meet",
    details: "https://meet.google.com/core-qa",
  };
  const withMethod = await createPublicBooking({
    tenantId: tenantB.id,
    name: "Meeting Method",
    phone: `+1555${String(stamp).slice(-6)}93`,
    email: `meeting-method-${stamp}@example.com`,
    startsAt: utcAt(date, "09:00"),
    bookingDate: date,
    slotMinutes: 30,
    isTest: false,
    meetingMethod: meeting,
  });
  assert.equal(withMethod.ok, true, withMethod.ok ? "" : String(withMethod.error));

  const { data: stored, error } = await service
    .from("appointments")
    .select("meeting_method")
    .eq("id", withMethod.data.appointmentId)
    .single();
  assert.equal(error, null, String(error));
  assert.deepEqual(stored.meeting_method, meeting);

  const withoutMethod = await createPublicBooking({
    tenantId: tenantB.id,
    name: "No Method",
    phone: `+1555${String(stamp).slice(-6)}94`,
    email: `no-method-${stamp}@example.com`,
    startsAt: utcAt(date, "10:00"),
    bookingDate: date,
    slotMinutes: 30,
    isTest: false,
  });
  assert.equal(withoutMethod.ok, true, withoutMethod.ok ? "" : String(withoutMethod.error));

  const { data: empty, error: emptyError } = await service
    .from("appointments")
    .select("meeting_method")
    .eq("id", withoutMethod.data.appointmentId)
    .single();
  assert.equal(emptyError, null, String(emptyError));
  assert.equal(empty.meeting_method, null);
});

test("no hourly limit allows more than ten bookings in one hour", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: null, booking_max_per_day: null });

  const date = dateAfter(10);
  for (let index = 1; index <= 11; index += 1) {
    const result = await bookAt(tenantB.id, utcAt(date, "09:00"), 30 + index);
    assert.equal(result.ok, true, result.ok ? "" : String(result.error));
  }

  const day = (await capacityDays(tenantB.id)).find((entry) => entry.date === date);
  assert.equal(day.hours.find((entry) => entry.hour === 9).remaining, null);
  assert.equal(day.remaining, null);
});

test("max per day caps the date, a cancel frees it, and a date-only booking counts", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: null, booking_max_per_day: 2 });

  const date = dateAfter(11);
  const first = await bookAt(tenantB.id, utcAt(date, "09:00"), 41);
  assert.equal(first.ok, true, first.ok ? "" : String(first.error));
  assert.equal((await bookAt(tenantB.id, utcAt(date, "09:30"), 42)).ok, true);

  const third = await bookAt(tenantB.id, utcAt(date, "10:00"), 43);
  assert.equal(third.ok, false);
  assert.equal(third.error.detail.reason, "day_full");
  assert.equal(
    fullDayMessage("December 1, 2026"),
    "December 1, 2026 is fully booked. Please choose another day.",
  );

  await service.from("appointments").update({ status: "cancelled" }).eq("id", first.data.appointmentId);
  assert.equal((await bookAt(tenantB.id, utcAt(date, "10:00"), 44)).ok, true, "a cancel frees the day");

  const onlyDate = dateAfter(12);
  await setBookingSettings(tenantB.id, { booking_max_per_day: 1 });
  const dateOnly = await createPublicBooking({
    tenantId: tenantB.id,
    name: "Date Only",
    phone: `+1555${String(stamp).slice(-5)}0051`,
    email: `date-only-${stamp}@example.com`,
    startsAt: null,
    bookingDate: onlyDate,
    slotMinutes: 30,
    isTest: false,
  });
  assert.equal(dateOnly.ok, true, dateOnly.ok ? "" : String(dateOnly.error));
  const secondDateOnly = await createPublicBooking({
    tenantId: tenantB.id,
    name: "Date Only Two",
    phone: `+1555${String(stamp).slice(-5)}0052`,
    email: `date-only-two-${stamp}@example.com`,
    startsAt: null,
    bookingDate: onlyDate,
    slotMinutes: 30,
    isTest: false,
  });
  assert.equal(secondDateOnly.ok, false);
  assert.equal(secondDateOnly.error.detail.reason, "day_full");

  const { data: stored } = await service
    .from("appointments")
    .select("starts_at, booking_date")
    .eq("id", dateOnly.data.appointmentId)
    .single();
  assert.equal(stored.starts_at, null, "a date booking stores no time");
  assert.equal(stored.booking_date, onlyDate);
  const calendar = await listAppointments(clientB, tenantB.id);
  assert.equal(calendar.ok, true, String(calendar.error));
  assert.ok(
    calendar.data.some((row) => row.id === dateOnly.data.appointmentId),
    "the calendar shows the date booking",
  );
});

test("the bookable window clamps to opening hours and a closed day offers nothing", async () => {
  await setHours(tenantB.id, {
    ...OPEN_ALL_WEEK,
    monday: { closed: false, open: "07:00", close: "17:00" },
  });
  const monday = (() => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + 1);
    while (date.getUTCDay() !== 1) date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
  })();

  await setBookingSettings(tenantB.id, {
    booking_max_per_hour: 1,
    booking_window_start: "08:00",
    booking_window_end: "16:30",
  });
  let day = (await capacityDays(tenantB.id)).find((entry) => entry.date === monday);
  assert.ok(day, "the Monday is offered");
  assert.ok(day.slots.some((slot) => slot.start === utcAt(monday, "08:00")));
  assert.equal(
    day.slots.some((slot) => slot.start === utcAt(monday, "07:00")),
    false,
    "7am is outside the window",
  );
  assert.equal(
    day.slots.some((slot) => slot.start === utcAt(monday, "16:30")),
    false,
    "a 30-minute slot does not start at the window's end",
  );
  assert.ok(day.slots.some((slot) => slot.start === utcAt(monday, "16:00")));

  await setBookingSettings(tenantB.id, {
    booking_window_start: "06:00",
    booking_window_end: "18:00",
  });
  day = (await capacityDays(tenantB.id)).find((entry) => entry.date === monday);
  assert.ok(day.slots.some((slot) => slot.start === utcAt(monday, "07:00")), "the window clamps to opening");
  assert.ok(day.slots.some((slot) => slot.start === utcAt(monday, "16:30")));

  await setBookingSettings(tenantB.id, {
    booking_window_start: "20:00",
    booking_window_end: "22:00",
  });
  day = (await capacityDays(tenantB.id)).find((entry) => entry.date === monday);
  assert.equal(day, undefined, "a day entirely outside the window offers no slots");

  await setBookingSettings(tenantB.id, {
    booking_window_start: null,
    booking_window_end: null,
  });
  await setHours(tenantB.id, { ...OPEN_ALL_WEEK, monday: { closed: true, open: "09:00", close: "17:00" } });
  day = (await capacityDays(tenantB.id)).find((entry) => entry.date === monday);
  assert.equal(day, undefined, "a closed day offers no slots");
  await setHours(tenantB.id, OPEN_ALL_WEEK);
});

test("the queue admits, waits, promotes, expires, and a live hold is required to book", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: 10, booking_max_per_day: null });
  const date = dateAfter(13);
  const hour = 9;
  const start = utcAt(date, "09:00");
  const token = (index) => `queue-token-${stamp}-${String(index).padStart(2, "0")}`;

  const first = await enterBookingQueue(tenantB.id, date, hour, token(1));
  assert.equal(first.ok, true, String(first.error));
  assert.equal(first.data.status, "inside");

  for (let index = 2; index <= 10; index += 1) {
    const entered = await enterBookingQueue(tenantB.id, date, hour, token(index));
    assert.equal(entered.ok, true, String(entered.error));
    assert.equal(entered.data.status, "inside");
  }

  const eleventh = await enterBookingQueue(tenantB.id, date, hour, token(11));
  assert.equal(eleventh.data.status, "waiting");
  assert.equal(eleventh.data.position, 1);
  assert.equal(eleventh.data.inside, 10);

  await leaveBookingQueue(tenantB.id, date, hour, token(1));
  const promoted = await readBookingQueueState(tenantB.id, date, hour, token(11));
  assert.equal(promoted.data.status, "inside", "the next in line is let in");
  assert.equal(promoted.data.inside, 10);

  await service
    .from("booking_presence")
    .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
    .eq("tenant_id", tenantB.id)
    .eq("visitor_token", token(11));
  const timedOut = await readBookingQueueState(tenantB.id, date, hour, token(11));
  assert.equal(timedOut.data.status, "gone", "an expired place is removed");

  const booked = await bookWithToken(tenantB.id, start, 61, token(2));
  assert.equal(booked.ok, true, booked.ok ? "" : String(booked.error));
  const { data: consumed } = await service
    .from("booking_presence")
    .select("id")
    .eq("tenant_id", tenantB.id)
    .eq("visitor_token", token(2));
  assert.equal(consumed.length, 0, "a booking consumes its inside hold");
  const reused = await bookWithToken(tenantB.id, start, 62, token(2));
  assert.equal(reused.ok, false);
  assert.equal(reused.error.detail.reason, "hold_required", "one hold books one appointment");

  const noHold = await bookWithToken(tenantB.id, start, 63, null);
  assert.equal(noHold.ok, false);
  assert.equal(noHold.error.detail.reason, "hold_required", "the hour does not book without its hold");

  for (let index = 3; index <= 10; index += 1) {
    const next = await bookWithToken(tenantB.id, start, 60 + index, token(index));
    assert.equal(next.ok, true, next.ok ? "" : String(next.error));
  }

  const lastToken = `queue-token-${stamp}-12`;
  const last = await enterBookingQueue(tenantB.id, date, hour, lastToken);
  assert.equal(last.data.status, "inside");
  const lastBooking = await bookWithToken(tenantB.id, start, 64, lastToken);
  assert.equal(lastBooking.ok, true, lastBooking.ok ? "" : String(lastBooking.error));

  const closed = await enterBookingQueue(tenantB.id, date, hour, `queue-token-${stamp}-13`);
  assert.equal(closed.data.status, "full", "the queue closes when the hour fills");

  await setBookingSettings(tenantB.id, { booking_max_per_hour: 1 });
  const noQueue = await enterBookingQueue(tenantB.id, dateAfter(7), hour, `queue-token-${stamp}-14`);
  assert.equal(noQueue.data.status, "none", "no queue at the per-slot default");
});

test("live inside holds count against the hour and an expired hold cannot book", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: 3, booking_max_per_day: null });
  const date = dateAfter(14);
  const hour = 9;
  const start = utcAt(date, "09:00");

  assert.equal((await bookAt(tenantB.id, start, 120)).ok, true);
  const holdA = await holdAt(tenantB.id, start, 121);
  const holdB = await holdAt(tenantB.id, start, 122);
  assert.equal((await bookWithToken(tenantB.id, start, 123, holdA)).ok, true);
  assert.equal((await bookWithToken(tenantB.id, start, 124, holdB)).ok, true);

  const overflowHold = await holdAt(tenantB.id, start, 125);
  const overflow = await bookWithToken(tenantB.id, start, 126, overflowHold);
  assert.equal(overflow.ok, false);
  assert.equal(
    overflow.error.detail.reason,
    "hour_full",
    "three appointments plus a live hold overfill a three-place hour",
  );

  const expiredDate = dateAfter(15);
  const expiredStart = utcAt(expiredDate, "09:00");
  const expiredHold = await holdAt(
    tenantB.id,
    expiredStart,
    127,
    new Date(Date.now() - 60_000).toISOString(),
  );
  const expired = await bookWithToken(tenantB.id, expiredStart, 128, expiredHold);
  assert.equal(expired.ok, false);
  assert.equal(expired.error.detail.reason, "hold_required", "an expired place is not a hold");
});

test("scheduled cleanup removes an expired hold and admits the waiter behind it", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: 2, booking_max_per_day: null });
  const date = dateAfter(16);
  const hour = 9;
  const expiredToken = await holdAt(tenantB.id, utcAt(date, "09:00"), 130);
  await holdAt(tenantB.id, utcAt(date, "09:00"), 131);
  const waiterToken = `cleanup-waiter-${stamp}`;
  const waiter = await enterBookingQueue(tenantB.id, date, hour, waiterToken);
  assert.equal(waiter.data.status, "waiting");

  await service
    .from("booking_presence")
    .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
    .eq("tenant_id", tenantB.id)
    .eq("visitor_token", expiredToken);

  const { error: cleanupError } = await service.rpc("cleanup_booking_presence");
  assert.equal(cleanupError, null, String(cleanupError));
  const { data: rows } = await service
    .from("booking_presence")
    .select("visitor_token, status")
    .eq("tenant_id", tenantB.id)
    .in("visitor_token", [expiredToken, waiterToken]);
  assert.equal(
    rows.some((row) => row.visitor_token === expiredToken),
    false,
    "cleanup removes the expired hold",
  );
  assert.equal(
    rows.find((row) => row.visitor_token === waiterToken)?.status,
    "inside",
    "cleanup admits the waiter",
  );

  const [job] = await db`
    select jobname, schedule, command, active
      from cron.job
     where jobname = ${"cleanup-booking-presence"}
  `;
  assert.ok(job, "the cleanup job is scheduled");
  assert.equal(job.schedule, "* * * * *");
  assert.match(job.command, /cleanup_booking_presence/);
  assert.equal(job.active, true);
});

test("leaving the queue removes the waiting row and moves the next waiter up", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: 2, booking_max_per_day: null });
  const date = dateAfter(17);
  const hour = 9;
  await holdAt(tenantB.id, utcAt(date, "09:00"), 140);
  await holdAt(tenantB.id, utcAt(date, "09:00"), 141);

  const firstToken = `leave-waiter-${stamp}-a`;
  const secondToken = `leave-waiter-${stamp}-b`;
  const first = await enterBookingQueue(tenantB.id, date, hour, firstToken);
  assert.equal(first.data.position, 1);
  const second = await enterBookingQueue(tenantB.id, date, hour, secondToken);
  assert.equal(second.data.position, 2);

  await leaveBookingQueue(tenantB.id, date, hour, firstToken);
  const { data: rows } = await service
    .from("booking_presence")
    .select("visitor_token")
    .eq("tenant_id", tenantB.id)
    .eq("booking_date", date)
    .eq("slot_hour", hour);
  assert.equal(rows.some((row) => row.visitor_token === firstToken), false);
  const moved = await readBookingQueueState(tenantB.id, date, hour, secondToken);
  assert.equal(moved.data.status, "waiting");
  assert.equal(moved.data.position, 1, "the waiter behind moves up one place");
});

test("a capacity race, a lowered limit and a 60-minute slot keep their rules", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, {
    booking_slot_minutes: 30,
    booking_max_per_hour: 2,
    booking_max_per_day: null,
  });

  const date = dateAfter(6);
  assert.equal((await bookAt(tenantB.id, utcAt(date, "09:00"), 71)).ok, true);
  const raceToken = await holdAt(tenantB.id, utcAt(date, "09:30"), 72);
  const race = await Promise.all([
    bookWithToken(tenantB.id, utcAt(date, "09:30"), 72, raceToken),
    bookWithToken(tenantB.id, utcAt(date, "09:30"), 73, raceToken),
  ]);
  assert.equal(race.filter((result) => result.ok).length, 1, "one last seat, one booking");
  assert.equal(
    race.filter((result) => !result.ok && result.error.detail.reason === "hold_required").length,
    1,
    "one last seat, one clean refusal",
  );

  const lowerDate = dateAfter(3);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: 5 });
  assert.equal((await bookAt(tenantB.id, utcAt(lowerDate, "09:00"), 74)).ok, true);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: 2 });
  assert.equal((await bookAt(tenantB.id, utcAt(lowerDate, "09:30"), 75)).ok, true);
  const lowered = await bookAt(tenantB.id, utcAt(lowerDate, "09:30"), 76);
  assert.equal(lowered.ok, false);
  assert.equal(lowered.error.detail.reason, "hour_full", "a lowered limit refuses new bookings");
  const { count } = await service
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantB.id)
    .gte("starts_at", utcAt(lowerDate, "09:00"))
    .lt("starts_at", utcAt(lowerDate, "10:00"));
  assert.equal(count, 2, "the bookings already made stay");

  const both = dateAfter(5);
  await setBookingSettings(tenantB.id, { booking_max_per_hour: 10, booking_max_per_day: 3 });
  const bothDay = (await capacityDays(tenantB.id)).find((entry) => entry.date === both);
  assert.equal(bothDay.remaining, 3, "the date shows its daily count");
  assert.equal(
    bothDay.hours.find((entry) => entry.hour === 9).remaining,
    10,
    "the hour shows its hourly count",
  );

  await setBookingSettings(tenantB.id, { booking_slot_minutes: 60, booking_max_per_hour: 1 });
  const longDay = (await capacityDays(tenantB.id)).find((entry) => entry.date === dateAfter(4));
  assert.ok(longDay.slots.some((slot) => slot.start === utcAt(longDay.date, "09:00")));
  assert.equal(
    longDay.slots.some((slot) => slot.start === utcAt(longDay.date, "09:30")),
    false,
    "a 60-minute page has no half-hour slot",
  );
  const longBooking = await createPublicBooking({
    tenantId: tenantB.id,
    name: "Long Slot",
    phone: `+1555${String(stamp).slice(-5)}0081`,
    email: `long-${stamp}@example.com`,
    startsAt: utcAt(longDay.date, "09:00"),
    bookingDate: longDay.date,
    slotMinutes: 60,
    isTest: false,
  });
  assert.equal(longBooking.ok, true, longBooking.ok ? "" : String(longBooking.error));
  const { data: stored } = await service
    .from("appointments")
    .select("starts_at, ends_at")
    .eq("id", longBooking.data.appointmentId)
    .single();
  assert.equal(
    new Date(stored.ends_at).getTime() - new Date(stored.starts_at).getTime(),
    60 * 60_000,
    "a 60-minute slot stores a 60-minute appointment",
  );

  await setBookingSettings(tenantB.id, { booking_slot_minutes: 30, booking_max_per_hour: null });
  const noLimitQueue = await enterBookingQueue(
    tenantB.id,
    dateAfter(3),
    9,
    `queue-token-${stamp}-20`,
  );
  assert.equal(noLimitQueue.data.status, "none", "no queue when the hourly limit is no limit");
});

test("a mid-day settings change leaves booked times alone and applies to new bookings", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, {
    booking_slot_minutes: 30,
    booking_max_per_hour: 1,
    booking_max_per_day: null,
    booking_window_start: null,
    booking_window_end: null,
  });

  const date = dateAfter(2);
  const first = await bookAt(tenantB.id, utcAt(date, "09:00"), 91);
  assert.equal(first.ok, true, first.ok ? "" : String(first.error));

  await setBookingSettings(tenantB.id, {
    booking_slot_minutes: 60,
    booking_max_per_hour: null,
  });

  const { data: stored } = await service
    .from("appointments")
    .select("starts_at, ends_at")
    .eq("id", first.data.appointmentId)
    .single();
  assert.equal(new Date(stored.starts_at).toISOString(), utcAt(date, "09:00"));
  assert.equal(
    new Date(stored.ends_at).getTime() - new Date(stored.starts_at).getTime(),
    30 * 60_000,
    "the booked end is unchanged",
  );

  const day = (await capacityDays(tenantB.id)).find((entry) => entry.date === date);
  assert.ok(day.slots.some((slot) => slot.start === utcAt(date, "10:00")));
  assert.equal(
    day.slots.some((slot) => slot.start === utcAt(date, "09:30")),
    false,
    "the new 60-minute page has no half-hour slot",
  );
  const second = await createPublicBooking({
    tenantId: tenantB.id,
    name: "After Change",
    phone: `+1555${String(stamp).slice(-5)}0091`,
    email: `after-change-${stamp}@example.com`,
    startsAt: utcAt(date, "10:00"),
    bookingDate: date,
    slotMinutes: 60,
    isTest: false,
  });
  assert.equal(second.ok, true, second.ok ? "" : String(second.error));
});

test("the booking action refuses a full hour and writes no appointment row", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, {
    booking_slot_minutes: 30,
    booking_max_per_hour: 2,
    booking_max_per_day: null,
    booking_window_start: null,
    booking_window_end: null,
  });

  bookingActionAddress = "203.0.113.21";
  const date = dateAfter(1);
  const before = await countTimedAppointmentsOn(tenantB.id, date);

  const firstToken = await actionHold(date, utcAt(date, "09:00"), "901");
  const first = await createBookingAction(
    bookingActionInput({ date, start: utcAt(date, "09:00"), suffix: "901", token: firstToken }),
  );
  assert.equal(first.error, null, String(first.error));
  assert.ok(first.when);
  const secondToken = await actionHold(date, utcAt(date, "09:30"), "902");
  const second = await createBookingAction(
    bookingActionInput({ date, start: utcAt(date, "09:30"), suffix: "902", token: secondToken }),
  );
  assert.equal(second.error, null, String(second.error));
  assert.equal(await countTimedAppointmentsOn(tenantB.id, date), before + 2);

  const refused = await createBookingAction(
    bookingActionInput({ date, start: utcAt(date, "09:00"), suffix: "903" }),
  );
  assert.ok(refused.error);
  assert.match(refused.error, /9:00 AM has reached its limit/);
  assert.equal(refused.when, null);
  assert.equal(
    await countTimedAppointmentsOn(tenantB.id, date),
    before + 2,
    "the full-hour refusal created no row",
  );
});

test("the booking action refuses a full day and writes no appointment row", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, {
    booking_slot_minutes: 30,
    booking_max_per_hour: null,
    booking_max_per_day: 1,
    booking_window_start: null,
    booking_window_end: null,
  });

  bookingActionAddress = "203.0.113.22";
  const date = dateAfter(7);
  const before = await countTimedAppointmentsOn(tenantB.id, date);

  const first = await createBookingAction(
    bookingActionInput({ date, start: utcAt(date, "09:00"), suffix: "911" }),
  );
  assert.equal(first.error, null, String(first.error));
  assert.equal(await countTimedAppointmentsOn(tenantB.id, date), before + 1);

  const refused = await createBookingAction(
    bookingActionInput({ date, start: utcAt(date, "10:00"), suffix: "912" }),
  );
  assert.ok(refused.error);
  assert.match(refused.error, /is fully booked/);
  assert.equal(refused.when, null);
  assert.equal(
    await countTimedAppointmentsOn(tenantB.id, date),
    before + 1,
    "the full-day refusal created no row",
  );
});

test("the booking action refuses a forged time outside opening hours or the window and writes no row", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, {
    booking_slot_minutes: 30,
    booking_max_per_hour: 1,
    booking_max_per_day: null,
    booking_window_start: "10:00",
    booking_window_end: "12:00",
  });

  bookingActionAddress = "203.0.113.23";
  const date = dateAfter(5);
  const before = await countTimedAppointmentsOn(tenantB.id, date);

  const outsideWindow = await createBookingAction(
    bookingActionInput({ date, start: utcAt(date, "09:00"), suffix: "921" }),
  );
  assert.ok(outsideWindow.error);
  assert.match(outsideWindow.error, /no longer available/);
  assert.equal(outsideWindow.when, null);

  const outsideOpening = await createBookingAction(
    bookingActionInput({ date, start: utcAt(date, "18:00"), suffix: "922" }),
  );
  assert.ok(outsideOpening.error);
  assert.match(outsideOpening.error, /no longer available/);
  assert.equal(outsideOpening.when, null);

  assert.equal(await countTimedAppointmentsOn(tenantB.id, date), before, "no forged booking row");
});

test("the booking action stores a note, returns the method and a calendar file, and refuses over 500 characters", async () => {
  await setHours(tenantB.id, OPEN_ALL_WEEK);
  await setBookingSettings(tenantB.id, {
    booking_slot_minutes: 30,
    booking_max_per_hour: 1,
    booking_max_per_day: null,
    booking_window_start: null,
    booking_window_end: null,
  });

  bookingActionAddress = "203.0.113.31";
  const date = dateAfter(1);
  const start = utcAt(date, "11:00");
  const note = "Park behind the shop and ring the bell.";

  const booked = await createBookingAction(
    bookingActionInput({ date, start, suffix: "931", notes: note }),
  );
  assert.equal(booked.error, null, String(booked.error));
  assert.ok(booked.when);
  assert.equal(booked.meetingMethod?.label, "Phone call");
  assert.match(String(booked.ics), /BEGIN:VEVENT/);
  assert.equal(
    booked.ics.split("BEGIN:VEVENT").length - 1,
    1,
    "the calendar file carries one event",
  );

  const { data: stored } = await service
    .from("appointments")
    .select("notes")
    .eq("tenant_id", tenantB.id)
    .eq("starts_at", start)
    .single();
  assert.equal(stored.notes, note);

  const tooLong = await createBookingAction(
    bookingActionInput({ date, start: utcAt(date, "12:00"), suffix: "932", notes: "y".repeat(501) }),
  );
  assert.ok(tooLong.error);
  assert.match(tooLong.error, /500 characters/);
  assert.equal(tooLong.when, null);

  const { data: refused } = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenantB.id)
    .eq("starts_at", utcAt(date, "12:00"));
  assert.equal(refused.length, 0, "the over-limit note wrote no appointment");
});

test("a manual message lands in the contact history with its delivery status", async () => {
  const contact = await addContact(tenantA.id, {
    phone: `+1555${String(stamp).slice(-6)}07`,
    name: "Message Person",
  });

  const created = await createOutboundMessage(clientA, tenantA.id, {
    contactId: contact.id,
    channel: "sms",
    body: "Hi from the CRM.",
  });
  assert.equal(created.ok, true, String(created.error));
  assert.equal(created.data.status, "queued");

  const history = await listMessagesForContact(clientA, tenantA.id, contact.id);
  assert.equal(history.ok, true, String(history.error));
  assert.equal(history.data.length, 1);
  assert.equal(history.data[0].body, "Hi from the CRM.");

  // The send runs server-side, so the delivery result is written with the
  // service role; clients only read their history.
  const sent = await markMessageResult(service, created.data.id, { status: "sent" });
  assert.equal(sent.ok, true, String(sent.error));
  assert.equal(sent.data?.status, "sent");
});
