import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The calendar week reader: one business's appointments, the day rows with
 * their times, the week counts, the free slots and the empty sentences.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP calendar content gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
const { CALENDAR_EMPTY, freeSlotWords, getCalendarWeek, weekDayKeys } = await import(
  "@/lib/db/calendar-content"
);

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const NOW = new Date("2026-12-14T08:00:00Z");
const DAYS = weekDayKeys(NOW, "UTC");
const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

let tenantA;
let tenantB;
let busyDayId;
let emptyDayId;
let otherBusinessAppointment;

async function tenant(label) {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Calendar QA ${label} ${stamp}`,
      slug: `calendar-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "8" : "9"}`,
      timezone: "UTC",
      a2p_status: "not_required",
      business_hours: OPEN_ALL_WEEK,
      booking_slot_minutes: 30,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function person(tenantId, name, phone) {
  const row = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone,
      source: "manual",
      lifecycle: "lead",
      tags: [],
      booked: true,
      no_show: false,
      job_done: false,
      review_left: false,
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  return row.data.id;
}

async function booking(tenantId, contactId, startsAt, status) {
  const start = new Date(startsAt);
  const end = new Date(start.getTime() + 30 * 60_000);
  const row = await service.from("appointments").insert({
    tenant_id: tenantId,
    contact_id: contactId,
    title: `Booking ${status}`,
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
    status,
    is_test: false,
    meeting_method: { id: "phone", label: "Phone call", details: "" },
  });
  assert.equal(row.error, null, String(row.error));
}

beforeAll(async () => {
  tenantA = await tenant("a");
  tenantB = await tenant("b");
  const first = await person(tenantA, "First Person", `+1555${String(stamp).slice(-5)}1`);
  const second = await person(tenantA, "Second Person", `+1555${String(stamp).slice(-5)}2`);
  const third = await person(tenantA, "Third Person", `+1555${String(stamp).slice(-5)}3`);
  const other = await person(tenantB, "Other Business Person", `+1555${String(stamp).slice(-5)}4`);

  busyDayId = DAYS[1];
  emptyDayId = DAYS[3];
  const cancelledDay = DAYS[2];

  await booking(tenantA, first, `${busyDayId}T10:00:00Z`, "booked");
  await booking(tenantA, second, `${busyDayId}T11:00:00Z`, "confirmed");
  await booking(tenantA, third, `${busyDayId}T13:00:00Z`, "no_show");
  await booking(tenantA, first, `${cancelledDay}T14:00:00Z`, "cancelled");
  await booking(tenantB, other, `${busyDayId}T09:00:00Z`, "confirmed");

  const otherRows = await service
    .from("appointments")
    .select("id")
    .eq("tenant_id", tenantB);
  otherBusinessAppointment = otherRows.data?.[0]?.id ?? "";
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("only this business's appointments are read", async () => {
  const result = await getCalendarWeek(
    service,
    tenantA,
    "UTC",
    DAYS,
    OPEN_ALL_WEEK,
    30,
    busyDayId,
    NOW,
  );
  assert.equal(result.ok, true);
  const ids = result.data.week.days.flatMap((day) => day.blocks.map((block) => block.id));
  assert.equal(ids.includes(otherBusinessAppointment), false);
  assert.equal(result.data.week.counts.visits, 4);
});

test("a day with three visits shows all three with their times", async () => {
  const result = await getCalendarWeek(
    service,
    tenantA,
    "UTC",
    DAYS,
    OPEN_ALL_WEEK,
    30,
    busyDayId,
    NOW,
  );
  assert.equal(result.ok, true);
  const day = result.data.selected;
  assert.equal(day.key, busyDayId);
  assert.equal(day.blocks.length, 3);
  assert.deepEqual(
    day.blocks.map((block) => block.name).sort(),
    ["First Person", "Second Person", "Third Person"],
  );
  assert.match(day.blocks[0].timeRange, /10:00 AM to 10:30 AM/);
  assert.equal(day.blocks[0].method, "Phone call");
  assert.ok(day.blocks[0].bookedAgo.startsWith("Booked"));
});

test("an empty day shows its sentence", async () => {
  const result = await getCalendarWeek(
    service,
    tenantA,
    "UTC",
    DAYS,
    OPEN_ALL_WEEK,
    30,
    emptyDayId,
    NOW,
  );
  assert.equal(result.ok, true);
  assert.equal(result.data.selected.blocks.length, 0);
  assert.equal(CALENDAR_EMPTY.day, "No booking on this day.");
  assert.equal(CALENDAR_EMPTY.week, "No booking this week.");
  assert.equal(
    CALENDAR_EMPTY.page,
    "No booking has been made yet. Share your booking page and the first one will appear here.",
  );

  const quiet = await getCalendarWeek(
    service,
    tenantB,
    "UTC",
    DAYS,
    OPEN_ALL_WEEK,
    30,
    null,
    NOW,
  );
  assert.equal(quiet.data.week.days.filter((day) => day.blocks.length > 0).length, 1);
});

test("the week counts match the rows and a no-show is counted once", async () => {
  const result = await getCalendarWeek(
    service,
    tenantA,
    "UTC",
    DAYS,
    OPEN_ALL_WEEK,
    30,
    busyDayId,
    NOW,
  );
  const rows = result.data.week.days.flatMap((day) => day.blocks);
  const counts = result.data.week.counts;
  assert.equal(counts.visits, rows.length);
  assert.equal(counts.confirmed, rows.filter((row) => row.status === "confirmed").length);
  assert.equal(counts.noShow, 1);
  assert.equal(counts.cancelled, 1);
  assert.equal(rows.filter((row) => row.status === "no_show").length, 1);
  assert.equal(result.data.week.busiest.count, 3);
  assert.equal(result.data.week.busiest.label, "Tuesday");
});

test("the free slots left match the opening hours minus the booked ones", async () => {
  const result = await getCalendarWeek(
    service,
    tenantA,
    "UTC",
    DAYS,
    OPEN_ALL_WEEK,
    30,
    busyDayId,
    NOW,
  );
  const busy = result.data.selected;
  // 9:00 to 17:00 is 16 slots of 30 minutes; three bookings hold three.
  assert.equal(busy.freeSlots, 13);
  assert.equal(freeSlotWords(busy), "13 slots left, 9:00 AM to 5:00 PM");

  const cancelledDay = result.data.week.days.find((day) => day.blocks.some((b) => b.status === "cancelled"));
  assert.equal(cancelledDay.freeSlots, 16, "a cancelled booking holds no slot");
  assert.equal(freeSlotWords(cancelledDay), "16 slots left, 9:00 AM to 5:00 PM");

  const closedDay = await getCalendarWeek(
    service,
    tenantA,
    "UTC",
    DAYS,
    { ...OPEN_ALL_WEEK, monday: { closed: true } },
    30,
    DAYS[0],
    NOW,
  );
  assert.equal(closedDay.data.selected.freeSlots, 0);
  assert.equal(freeSlotWords(closedDay.data.selected), CALENDAR_EMPTY.freeClosed);
});

test("an appointment id from another business reads nothing", async () => {
  const result = await getCalendarWeek(
    service,
    tenantA,
    "UTC",
    DAYS,
    OPEN_ALL_WEEK,
    30,
    busyDayId,
    NOW,
  );
  const busy = result.data.selected;
  assert.equal(busy.blocks.length, 3);
  for (const block of busy.blocks) assert.notEqual(block.id, otherBusinessAppointment);

  const fromOther = await getCalendarWeek(
    service,
    tenantB,
    "UTC",
    DAYS,
    OPEN_ALL_WEEK,
    30,
    busyDayId,
    NOW,
  );
  const ids = fromOther.data.week.days.flatMap((day) => day.blocks.map((block) => block.id));
  assert.deepEqual(ids, [otherBusinessAppointment]);
  assert.equal(fromOther.data.selected.blocks.every((block) => block.id !== busy.blocks[0].id), true);
});

test("the first visible day includes bookings from the previous UTC date at local midnight", async () => {
  const localDay = DAYS[2];
  const result = await getCalendarWeek(
    service, tenantA, "Pacific/Kiritimati", [localDay], OPEN_ALL_WEEK, 30, localDay, NOW,
  );
  assert.equal(result.ok, true);
  assert.equal(result.data.selected.blocks.length, 3);
  assert.equal(result.data.week.counts.visits, 3);
});
