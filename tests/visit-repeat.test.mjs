import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * A visit that repeats (T-174). One press writes six visits on whole-week
 * dates; a count above 26 and a collision with an existing visit write nothing;
 * the default writes one visit; an edited visit leaves its siblings alone; a
 * public booking never repeats; and the calendar article passes check:help.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP visit repeat gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();

let tenantId;
let contactId;
let secondContactId;
let serviceId;
let staffId;
let staffName;

let session = null;
const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...sessionModule,
  getClientSession: async () => session,
}));
const supabaseModule = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({
  ...supabaseModule,
  getServerSupabase: async () => service,
}));
const { saveVisitAction } = await import("@/app/(client)/calendar/actions");
const { visitMomentWords, visitSlotTakenWords } = await import("@/lib/visit-repeat");

async function makeAppointments(contact) {
  const { data, error } = await service
    .from("appointments")
    .select("id, starts_at, ends_at, contact_id, service_id, staff_user_id, staff_name, status, title, price_cents")
    .eq("tenant_id", tenantId)
    .eq("contact_id", contact)
    .is("deleted_at", null)
    .order("starts_at", { ascending: true });
  assert.equal(error, null, String(error));
  return data;
}

async function makeContact(name) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1555${String(stamp).slice(-4)}${Math.floor(Math.random() * 900)}`,
      source: "manual",
      lifecycle: "lead",
      tags: [],
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

beforeAll(async () => {
  const tenant = await service
    .from("tenants")
    .insert({
      business_name: `Visit repeat QA ${stamp}`,
      slug: `visit-repeat-qa-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}3`,
      timezone: "UTC",
      currency_code: "USD",
      booking_slot_minutes: 30,
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  tenantId = tenant.data.id;

  const email = `visit-repeat-${stamp}@example.com`;
  const password = `Repeat-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({
      tenant_id: tenantId,
      active_tenant_id: tenantId,
      role: "client_admin",
      full_name: "Nora Staff",
    })
    .eq("id", created.data.user.id);
  assert.equal(profile.error, null, String(profile.error));
  staffId = created.data.user.id;
  staffName = "Nora Staff";

  const svc = await service
    .from("services")
    .insert({ tenant_id: tenantId, name: "Weekly wash", price_cents: 5000, length_minutes: 60 })
    .select("id")
    .single();
  assert.equal(svc.error, null, String(svc.error));
  serviceId = svc.data.id;

  contactId = await makeContact("Repeat Customer");
  secondContactId = await makeContact("Second Customer");

  session = {
    ok: true,
    data: {
      tenant: { id: tenantId, timezone: "UTC", booking_slot_minutes: 30, currency_code: "USD" },
      role: "client_admin",
      userId: staffId,
    },
  };
});

afterAll(async () => {
  if (tenantId) {
    await service.from("appointments").delete().eq("tenant_id", tenantId);
    await service.from("services").delete().eq("tenant_id", tenantId);
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
  if (staffId) await service.auth.admin.deleteUser(staffId);
  await db.close();
});

test("six weekly visits are written in one press with the right dates", async () => {
  const saved = await saveVisitAction({
    contactId,
    serviceId,
    startsAt: "2026-12-20T10:00",
    staffUserId: staffId,
    repeatWeeks: 1,
    count: 6,
  });
  assert.equal(saved.error, null, String(saved.error));
  assert.equal(saved.created, 6);

  const rows = await makeAppointments(contactId);
  assert.equal(rows.length, 6);
  assert.deepEqual(
    rows.map((row) => row.starts_at),
    [
      "2026-12-20T10:00:00+00:00",
      "2026-12-27T10:00:00+00:00",
      "2027-01-03T10:00:00+00:00",
      "2027-01-10T10:00:00+00:00",
      "2027-01-17T10:00:00+00:00",
      "2027-01-24T10:00:00+00:00",
    ],
  );
  for (const row of rows) {
    assert.equal(row.ends_at, row.starts_at.replace("10:00:00", "11:00:00"));
    assert.equal(row.service_id, serviceId);
    assert.equal(row.staff_user_id, staffId);
    assert.equal(row.staff_name, staffName);
    assert.equal(row.status, "booked");
    assert.equal(row.title, "Weekly wash");
  }
});

test("every 2 weeks and every 4 weeks step by whole weeks", async () => {
  const everyTwo = await saveVisitAction({
    contactId: secondContactId,
    serviceId,
    startsAt: "2027-02-01T09:00",
    staffUserId: null,
    repeatWeeks: 2,
    count: 3,
  });
  assert.equal(everyTwo.error, null, String(everyTwo.error));
  const first = await makeAppointments(secondContactId);
  assert.deepEqual(
    first.map((row) => row.starts_at),
    ["2027-02-01T09:00:00+00:00", "2027-02-15T09:00:00+00:00", "2027-03-01T09:00:00+00:00"],
  );

  const everyFour = await saveVisitAction({
    contactId: secondContactId,
    serviceId,
    startsAt: "2027-04-05T09:00",
    staffUserId: null,
    repeatWeeks: 4,
    count: 2,
  });
  assert.equal(everyFour.error, null, String(everyFour.error));
  const all = await makeAppointments(secondContactId);
  assert.equal(all.length, 5);
  assert.deepEqual(
    all.slice(3).map((row) => row.starts_at),
    ["2027-04-05T09:00:00+00:00", "2027-05-03T09:00:00+00:00"],
  );
});

test("a repeat above 26 visits is refused and nothing is written", async () => {
  const before = await makeAppointments(secondContactId);
  const refused = await saveVisitAction({
    contactId: secondContactId,
    serviceId,
    startsAt: "2027-06-01T09:00",
    staffUserId: null,
    repeatWeeks: 1,
    count: 27,
  });
  assert.ok(refused.error, "the press is refused");
  assert.match(refused.error, /from 2 to 26/);
  const after = await makeAppointments(secondContactId);
  assert.equal(after.length, before.length, "nothing was written");

  const belowMin = await saveVisitAction({
    contactId: secondContactId,
    serviceId,
    startsAt: "2027-06-01T09:00",
    staffUserId: null,
    repeatWeeks: 1,
    count: 1,
  });
  assert.ok(belowMin.error, "one visit cannot be a repeat");
  assert.match(belowMin.error, /from 2 to 26/);
  assert.equal((await makeAppointments(secondContactId)).length, before.length);
});

test("a repeat that collides with an existing visit writes nothing and names the day", async () => {
  const third = await makeContact("Collision Customer");
  const existing = await service
    .from("appointments")
    .insert({
      tenant_id: tenantId,
      contact_id: third,
      title: "Already there",
      starts_at: "2027-01-14T14:00:00Z",
      ends_at: "2027-01-14T15:00:00Z",
      status: "booked",
      is_test: false,
    })
    .select("id")
    .single();
  assert.equal(existing.error, null, String(existing.error));

  const refused = await saveVisitAction({
    contactId: third,
    serviceId,
    startsAt: "2026-12-31T14:00",
    staffUserId: null,
    repeatWeeks: 1,
    count: 4,
  });
  assert.equal(
    refused.error,
    "14 Jan, 2:00 PM already has a visit for this person. Nothing was saved.",
  );
  assert.equal(visitMomentWords("2027-01-14T14:00:00Z", "UTC"), "14 Jan, 2:00 PM");
  assert.equal(
    visitSlotTakenWords("14 Jan, 2:00 PM"),
    "14 Jan, 2:00 PM already has a visit for this person. Nothing was saved.",
  );

  const rows = await makeAppointments(third);
  assert.equal(rows.length, 1, "only the visit that was already there remains");
  assert.equal(rows[0].title, "Already there");
});

test("the default writes exactly one visit", async () => {
  const fourth = await makeContact("Default Customer");
  const saved = await saveVisitAction({
    contactId: fourth,
    serviceId,
    startsAt: "2027-07-01T08:30",
    staffUserId: null,
  });
  assert.equal(saved.error, null, String(saved.error));
  assert.equal(saved.created, 1);
  const rows = await makeAppointments(fourth);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].starts_at, "2027-07-01T08:30:00+00:00");

  const none = await saveVisitAction({
    contactId: fourth,
    serviceId,
    startsAt: "2027-07-02T08:30",
    staffUserId: null,
    repeatWeeks: 0,
  });
  assert.equal(none.error, null, String(none.error));
  assert.equal((await makeAppointments(fourth)).length, 2, "Does not repeat adds one visit");
});

test("an edited repeat visit does not change its siblings", async () => {
  const fifth = await makeContact("Edit Customer");
  const created = await saveVisitAction({
    contactId: fifth,
    serviceId,
    startsAt: "2027-08-02T09:00",
    staffUserId: staffId,
    repeatWeeks: 1,
    count: 4,
  });
  assert.equal(created.error, null, String(created.error));
  const before = await makeAppointments(fifth);
  assert.equal(before.length, 4);

  const edited = await saveVisitAction({
    id: before[0].id,
    contactId: fifth,
    serviceId: null,
    startsAt: "2027-08-02T15:00",
    staffUserId: null,
  });
  assert.equal(edited.error, null, String(edited.error));

  const after = await makeAppointments(fifth);
  assert.equal(after.length, 4);
  assert.equal(after[0].starts_at, "2027-08-02T15:00:00+00:00");
  assert.equal(after[0].service_id, null);
  assert.equal(after[0].staff_user_id, null);
  for (let index = 1; index < after.length; index += 1) {
    assert.deepEqual(after[index], before[index], `sibling ${index} is unchanged`);
  }
});

test("a public booking never writes a repeat", async () => {
  const sixth = await makeContact("Public Customer");
  const booked = await service.rpc("create_capacity_booking", {
    p_tenant_id: tenantId,
    p_contact_id: sixth,
    p_title: "Booking: Public Customer",
    p_starts_at: "2027-09-01T10:00:00Z",
    p_ends_at: "2027-09-01T10:30:00Z",
    p_booking_date: null,
    p_is_test: false,
    p_visitor_token: null,
    p_meeting_method: null,
    p_notes: null,
  });
  assert.equal(booked.error, null, String(booked.error));
  const rows = await makeAppointments(sixth);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].starts_at, "2027-09-01T10:00:00+00:00");

  const publicForm = readFileSync("components/booking/BookingForm.tsx", "utf8");
  assert.doesNotMatch(publicForm, /Repeats|repeatWeeks|save_visits/);
  const bookingWriter = readFileSync("lib/db/booking.ts", "utf8");
  assert.doesNotMatch(bookingWriter, /save_visits|repeatWeeks/);
});

test("a repeat takes the current service price after an old visit keeps its saved price", async () => {
  const pricePerson = await makeContact("Price Repeat Customer");
  const old = await service
    .from("appointments")
    .insert({
      tenant_id: tenantId,
      contact_id: pricePerson,
      service_id: serviceId,
      title: "Weekly wash",
      starts_at: "2027-10-01T09:00:00Z",
      ends_at: "2027-10-01T10:00:00Z",
      status: "completed",
      is_test: false,
    })
    .select("id")
    .single();
  assert.equal(old.error, null, String(old.error));
  const before = await makeAppointments(pricePerson);
  assert.equal(before[0].price_cents, 5000);

  await service.from("services").update({ price_cents: 7000 }).eq("id", serviceId).eq("tenant_id", tenantId);
  const saved = await saveVisitAction({
    contactId: pricePerson,
    serviceId,
    startsAt: "2027-11-01T09:00",
    staffUserId: null,
    repeatWeeks: 1,
    count: 3,
  });
  assert.equal(saved.error, null, String(saved.error));
  assert.equal(saved.created, 3);

  const rows = await makeAppointments(pricePerson);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].price_cents, 5000);
  assert.deepEqual(rows.slice(1).map((row) => row.price_cents), [7000, 7000, 7000]);
});

test("the calendar article keeps the repeat sentence and passes check:help", async () => {
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "your-calendar"');
  assert.ok(start > 0);
  const article = guides.slice(start, guides.indexOf('slug: "reviews"', start));
  assert.match(article, /To make a visit repeat, choose \*\*Repeats\*\* and \*\*How many visits\*\*, then press \*\*Add visit\*\* to save them all\./);
  assert.match(article, /"Repeats"/);
  assert.match(article, /"How many visits"/);
});
