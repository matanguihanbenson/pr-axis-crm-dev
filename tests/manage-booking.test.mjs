import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The customer's own link. Every proof here fails on the build before the page
 * and the reader exist: the reader returns nothing, the cancel writes nothing,
 * and the move has no function to call.
 */

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
mock.module("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.7" }),
  cookies: async () => ({ getAll: () => [], set: () => {} }),
}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP manage booking: Supabase environment is not set.");
  process.exit(0);
}

const { manageStateFor, manageCutoffHours } = await import("@/lib/appointment-manage");
const {
  readManagedBooking,
  cancelManagedBooking,
  moveManagedBooking,
  isManageTokenFormat,
} = await import("@/lib/db/appointment-manage");
const { getPublicBookingTenant, listBookingCounts } = await import("@/lib/db/booking");
const { buildBookingDays, bookingSettingsFrom } = await import("@/lib/booking");
const { cancelBookingAction, moveBookingAction } = await import("@/app/manage/[token]/actions");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const tenants = [];
const contacts = [];

const HOURS = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Manage booking QA ${label}`,
      slug: `manage-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}${label === "a" ? "1" : "2"}`,
      timezone: "UTC",
      a2p_status: "not_required",
      business_phone: "+15550001111",
      business_hours: HOURS,
      booking_slot_minutes: 30,
      booking_max_per_hour: 1,
      booking_meeting_methods: [{ id: "phone", label: "Phone call", details: "" }],
    })
    .select("id, slug")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function createContact(tenantId) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: "Manage QA Customer",
      phone: `+1555${String(stamp).slice(-6)}9`,
      email: `manage-qa-${stamp}@example.com`,
      source: "manual",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  contacts.push({ id: data.id, tenantId });
  return data.id;
}

async function createAppointment(tenantId, contactId, startsAt, extra = {}) {
  const token = randomBytes(24).toString("hex");
  const { data, error } = await service
    .from("appointments")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      title: "Booking: Manage QA Customer",
      starts_at: startsAt,
      ends_at: new Date(new Date(startsAt).getTime() + 30 * 60_000).toISOString(),
      status: "booked",
      is_test: false,
      manage_token: token,
      ...extra,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return { id: data.id, token };
}

function daysAhead(days, hour = 10, minute = 0) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(hour, minute, 0, 0);
  return date.toISOString();
}

/**
 * A weekday far enough ahead that no cutoff can close it. Each call takes a
 * later half hour, so one test's live booking never sits on another's slot.
 */
let weekdayOffset = 0;
function openWeekday() {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 5);
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  const minutes = 9 * 60 + 30 * weekdayOffset;
  weekdayOffset += 1;
  date.setUTCHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return date.toISOString();
}

/** The action ends in a redirect, which throws; its target says what happened. */
async function redirectOf(run) {
  try {
    await run();
  } catch (cause) {
    const digest = String(cause?.digest ?? "");
    if (digest.startsWith("NEXT_REDIRECT")) return digest;
    throw cause;
  }
  throw new Error("the action did not redirect");
}

afterAll(async () => {
  for (const tenantId of tenants) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

let tenantA;

beforeAll(async () => {
  tenantA = await createTenant("a");
  const paused = await createTenant("b");
  await service.from("tenants").update({ status: "paused" }).eq("id", paused.id);
});

test("an unknown token reads nothing, and a wrong shape never reaches the database", async () => {
  const unknown = await readManagedBooking(service, randomBytes(24).toString("hex"));
  assert.equal(unknown.ok, true);
  assert.equal(unknown.data, null);

  const short = await readManagedBooking(service, "abc123");
  assert.equal(short.ok, true);
  assert.equal(short.data, null);
});

test("the token is 48 hex characters and one token names one booking", async () => {
  assert.equal(isManageTokenFormat(randomBytes(24).toString("hex")), true);
  assert.equal(isManageTokenFormat("ZZ"), false);
  const contactId = await createContact(tenantA.id);
  const booking = await createAppointment(tenantA.id, contactId, openWeekday());
  const read = await readManagedBooking(service, booking.token);
  assert.equal(read.ok, true);
  assert.equal(read.data?.appointmentId, booking.id);
});

test("a token after the appointment time is past, and one inside the cutoff is closed", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  assert.equal(
    manageStateFor({ status: "booked", startsAt: "2026-12-14T11:00:00Z", now, cutoffHours: 12 }),
    "past",
  );
  assert.equal(
    manageStateFor({ status: "booked", startsAt: "2026-12-14T20:00:00Z", now, cutoffHours: 12 }),
    "closed",
  );
  assert.equal(
    manageStateFor({ status: "booked", startsAt: "2026-12-16T12:00:00Z", now, cutoffHours: 12 }),
    "cancellable",
  );
  assert.equal(manageStateFor({ status: "cancelled", startsAt: "2026-12-16T12:00:00Z", now, cutoffHours: 12 }), "cancelled");
  assert.equal(manageCutoffHours(null), 12);
  assert.equal(manageCutoffHours("not a number"), 12);
  assert.equal(manageCutoffHours("24"), 24);
});

test("a past appointment gives the phone state, not the cancel and move controls", async () => {
  const contactId = await createContact(tenantA.id);
  const past = daysAhead(-1);
  const booking = await createAppointment(tenantA.id, contactId, past);
  const read = await readManagedBooking(service, booking.token);
  assert.equal(read.ok, true);
  assert.equal(read.data?.state, "past");
  assert.equal(read.data?.businessPhone, "+15550001111");
});

test("a cancel sets the existing cancelled status and frees the slot", async () => {
  const contactId = await createContact(tenantA.id);
  const startsAt = openWeekday();
  const booking = await createAppointment(tenantA.id, contactId, startsAt);

  const holds = (starts) => starts.map((value) => new Date(value).toISOString());

  const before = await listBookingCounts(tenantA.id, "UTC");
  assert.equal(before.ok, true);
  assert.ok(holds(before.data.starts).includes(startsAt), "the booking holds the slot before the cancel");

  const digest = await redirectOf(async () => {
    const data = new FormData();
    data.set("token", booking.token);
    await cancelBookingAction(data);
  });
  assert.ok(digest.includes("done=cancelled"), digest);

  const row = await service
    .from("appointments")
    .select("status")
    .eq("id", booking.id)
    .single();
  assert.equal(row.data.status, "cancelled");

  const after = await listBookingCounts(tenantA.id, "UTC");
  assert.equal(after.ok, true);
  assert.equal(holds(after.data.starts).includes(startsAt), false, "the slot is free again");

  const audit = await db`
    select action, actor_role, target_id
    from public.audit_log
    where tenant_id = ${tenantA.id} and action = 'appointment.cancelled'`;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].actor_role, "customer");
  assert.equal(audit[0].target_id, booking.id);
});

test("a move to a free slot keeps the appointment and its token", async () => {
  const contactId = await createContact(tenantA.id);
  const booking = await createAppointment(tenantA.id, contactId, openWeekday());
  const target = daysAhead(7, 14);

  // The target must be on the page's own list, so the action can offer it.
  const tenant = await getPublicBookingTenant(tenantA.slug);
  assert.equal(tenant.ok, true);
  if (!tenant.ok || !tenant.data) throw new Error("the business must be open");
  const counts = await listBookingCounts(tenantA.id, "UTC", target.slice(0, 7));
  assert.equal(counts.ok, true);
  if (!counts.ok) throw new Error("counts");
  const days = buildBookingDays(
    tenant.data.business_hours,
    "UTC",
    counts.data,
    bookingSettingsFrom(tenant.data),
    new Date(),
    target.slice(0, 7),
  );
  const offered = days.some((day) => day.slots.some((slot) => slot.start === target));
  assert.equal(offered, true, "the target slot is offered by the booking page");

  const digest = await redirectOf(async () => {
    const data = new FormData();
    data.set("token", booking.token);
    data.set("start", target);
    await moveBookingAction(data);
  });
  assert.ok(digest.includes("done=moved"), digest);

  const row = await service
    .from("appointments")
    .select("starts_at, status, manage_token, id")
    .eq("id", booking.id)
    .single();
  assert.equal(new Date(row.data.starts_at).toISOString(), target);
  assert.equal(row.data.manage_token, booking.token, "a move keeps the same link");
  assert.equal(row.data.id, booking.id, "a move keeps the same appointment");
  assert.equal(row.data.status, "booked");
});

test("a booking inside the cutoff cannot be cancelled from the link", async () => {
  const contactId = await createContact(tenantA.id);
  const soon = new Date(Date.now() + 60 * 60_000).toISOString();
  const booking = await createAppointment(tenantA.id, contactId, soon);

  const read = await readManagedBooking(service, booking.token);
  assert.equal(read.ok, true);
  assert.equal(read.data?.state, "closed");

  const digest = await redirectOf(async () => {
    const data = new FormData();
    data.set("token", booking.token);
    await cancelBookingAction(data);
  });
  assert.ok(digest.includes("done=closed"), digest);

  const row = await service.from("appointments").select("status").eq("id", booking.id).single();
  assert.equal(row.data.status, "booked", "a late cancel writes nothing");
});

test("a move onto a taken slot is refused and the booking stays put", async () => {
  const contactId = await createContact(tenantA.id);
  const takenStart = daysAhead(8, 11);
  await createAppointment(tenantA.id, contactId, takenStart);
  const booking = await createAppointment(tenantA.id, contactId, openWeekday());

  const result = await moveManagedBooking(
    service,
    booking.token,
    takenStart,
    new Date(new Date(takenStart).getTime() + 30 * 60_000).toISOString(),
  );
  assert.equal(result.ok, false);
  assert.equal(result.ok === false ? result.reason : null, "taken");

  const row = await service.from("appointments").select("starts_at").eq("id", booking.id).single();
  assert.notEqual(row.data.starts_at, takenStart);
});

test("a move outside the open hours is refused by the page's own slot list", async () => {
  const contactId = await createContact(tenantA.id);
  const booking = await createAppointment(tenantA.id, contactId, openWeekday());
  const before = await service
    .from("appointments")
    .select("starts_at")
    .eq("id", booking.id)
    .single();
  const closed = daysAhead(7, 23);

  const digest = await redirectOf(async () => {
    const data = new FormData();
    data.set("token", booking.token);
    data.set("start", closed);
    await moveBookingAction(data);
  });
  assert.ok(digest.includes("done=taken"), digest);

  const after = await service
    .from("appointments")
    .select("starts_at")
    .eq("id", booking.id)
    .single();
  assert.equal(after.data.starts_at, before.data.starts_at);
});

test("a paused business gives the phone state and no slot list", async () => {
  const paused = tenants[1];
  const { data: pausedRow } = await service
    .from("tenants")
    .select("slug")
    .eq("id", paused)
    .single();
  const open = await getPublicBookingTenant(pausedRow.slug);
  assert.equal(open.ok, true);
  assert.equal(open.data, null, "a paused business resolves to no booking page");

  const contactId = await createContact(paused);
  const booking = await createAppointment(paused, contactId, openWeekday());
  const read = await readManagedBooking(service, booking.token);
  assert.equal(read.ok, true);
  assert.equal(read.data?.state, "cancellable");

  const digest = await redirectOf(async () => {
    const data = new FormData();
    data.set("token", booking.token);
    data.set("start", openWeekday());
    await moveBookingAction(data);
  });
  assert.ok(digest.includes("done=closed"), digest);
});

test("a mail that cannot be sent does not undo the cancel", async () => {
  const contactId = await createContact(tenantA.id);
  const booking = await createAppointment(tenantA.id, contactId, openWeekday());
  // A stored address that is not a mailbox makes the builder refuse, so the
  // send fails on purpose and nothing leaves the app.
  await service
    .from("tenants")
    .update({ notify_email: "not an address" })
    .eq("id", tenantA.id);

  try {
    const digest = await redirectOf(async () => {
      const data = new FormData();
      data.set("token", booking.token);
      await cancelBookingAction(data);
    });
    assert.ok(digest.includes("done=cancelled"), digest);

    const row = await service.from("appointments").select("status").eq("id", booking.id).single();
    assert.equal(row.data.status, "cancelled", "the cancel stands when the mail fails");

    const events = await db`
      select code, module, detail
      from public.health_events
      where tenant_id = ${tenantA.id} and code = 'CRM_MAIL_SEND_FAILED'`;
    assert.ok(events.length > 0, "the failed send is recorded");
    assert.equal(
      JSON.stringify(events.at(-1).detail).includes("manage-notify"),
      true,
      "the row names the manage mail",
    );
  } finally {
    await service.from("tenants").update({ notify_email: null }).eq("id", tenantA.id);
  }
});

test("the customer's read never carries a name, an email, a phone or a note", async () => {
  const contactId = await createContact(tenantA.id);
  const booking = await createAppointment(tenantA.id, contactId, openWeekday(), {
    notes: "A private note from the customer",
  });
  const read = await readManagedBooking(service, booking.token);
  assert.equal(read.ok, true);
  if (!read.ok || !read.data) throw new Error("the booking must be readable");

  assert.deepEqual(Object.keys(read.data).sort(), [
    "appointmentId",
    "businessName",
    "businessPhone",
    "cutoffHours",
    "endsAt",
    "isTest",
    "meeting",
    "slug",
    "startsAt",
    "state",
    "status",
    "tenantId",
    "timeZone",
    "updatedAt",
  ]);

  const seen = JSON.stringify(read.data);
  assert.equal(seen.includes("Manage QA Customer"), false, "no customer name");
  assert.equal(seen.includes(`manage-qa-${stamp}@example.com`), false, "no customer email");
  assert.equal(seen.includes("A private note"), false, "no note");
});
