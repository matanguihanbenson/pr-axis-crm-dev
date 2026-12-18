import { beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";

const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

let currentSession;
let updates = [];
let audits = [];

const tenantRow = {
  id: "tenant-a",
  booking_slot_minutes: 30,
  booking_max_per_hour: 1,
  booking_max_per_day: null,
  booking_window_start: null,
  booking_window_end: null,
  booking_intro: "",
  booking_meeting_methods: [{ id: "phone", label: "Phone call", details: "" }],
  booking_availability: null,
  booking_buffer_minutes: 0,
  booking_min_notice_minutes: 30,
  booking_days_off: [],
  business_hours: OPEN_ALL_WEEK,
};

const admin = {
  from(table) {
    return {
      update(patch) {
        return {
          eq(column, value) {
            updates.push({ table, patch, column, value });
            if (table === "tenants" && column === "id" && value === tenantRow.id) {
              Object.assign(tenantRow, patch);
            }
            return Promise.resolve({ error: null });
          },
        };
      },
    };
  },
};

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => currentSession,
}));
mock.module("@/lib/supabase/admin", () => ({ getAdminSupabase: () => admin }));

const auditModule = await import("@/lib/db/audit");
mock.module("@/lib/db/audit", () => ({
  ...auditModule,
  recordAuditOrThrow: async (input) => {
    audits.push(input);
  },
}));

const logModule = await import("@/lib/errors/log");
mock.module("@/lib/errors/log", () => ({
  ...logModule,
  failAction: async (error) => error.message,
}));

const { saveBookingAvailabilityAction } = await import("@/app/(client)/booking/actions");

function signIn(role = "client_admin") {
  currentSession = {
    ok: true,
    data: { tenant: { ...tenantRow }, role, userId: "user-1" },
  };
}

const WEEKDAYS = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    day === "monday"
      ? { enabled: true, start: "09:00", end: "17:00" }
      : { enabled: false, start: "", end: "" },
  ]),
);

const INPUT = {
  slotMinutes: "60",
  bufferMinutes: "30",
  minNoticeMinutes: "120",
  weekdays: WEEKDAYS,
  daysOff: [{ date: "2026-12-25", note: "Holiday" }],
};

beforeEach(() => {
  Object.assign(tenantRow, {
    booking_slot_minutes: 30,
    booking_availability: null,
    booking_buffer_minutes: 0,
    booking_min_notice_minutes: 30,
    booking_days_off: [],
  });
  signIn();
  updates = [];
  audits = [];
});

test("an Owner save writes all availability fields and one audit row", async () => {
  const result = await saveBookingAvailabilityAction(INPUT);

  assert.equal(result.error, null);
  assert.equal(result.notice, "Your hours are saved");
  assert.equal(updates.length, 1);
  assert.equal(updates[0].table, "tenants");
  assert.equal(updates[0].value, "tenant-a");
  assert.deepEqual(updates[0].patch.booking_availability, {
    monday: { open: "09:00", close: "17:00" },
  });
  assert.equal(updates[0].patch.booking_slot_minutes, 60);
  assert.equal(updates[0].patch.booking_buffer_minutes, 30);
  assert.equal(updates[0].patch.booking_min_notice_minutes, 120);
  assert.deepEqual(updates[0].patch.booking_days_off, [{ date: "2026-12-25", note: "Holiday" }]);

  assert.equal(audits.length, 1);
  assert.equal(audits[0].tenantId, "tenant-a");
  assert.equal(audits[0].action, "tenant.booking_availability_updated");
  assert.equal(audits[0].detail.source, "client");
  assert.equal(audits[0].detail.before.availability, null);
  assert.deepEqual(audits[0].detail.after.availability, {
    monday: { open: "09:00", close: "17:00" },
  });
});

test("a Staff save is refused before any write or audit row", async () => {
  signIn("client_user");
  const result = await saveBookingAvailabilityAction(INPUT);

  assert.ok(result.error);
  assert.equal(updates.length, 0);
  assert.equal(audits.length, 0);
});

const BLANK_WEEKDAYS = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { enabled: false, start: "", end: "" },
  ]),
);

test("saving only a buffer when no availability was set keeps the opening-hours fallback", async () => {
  const result = await saveBookingAvailabilityAction({
    slotMinutes: "30",
    bufferMinutes: "30",
    minNoticeMinutes: "30",
    weekdays: BLANK_WEEKDAYS,
    daysOff: [],
  });

  assert.equal(result.error, null);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].patch.booking_availability, null);
  assert.equal(updates[0].patch.booking_buffer_minutes, 30);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].detail.after.availability, null);
});

test("saving untouched prefilled weekdays keeps availability null", async () => {
  const prefilled = Object.fromEntries(
    Object.entries(OPEN_ALL_WEEK).map(([day, hours]) => [
      day,
      { enabled: true, start: hours.open, end: hours.close },
    ]),
  );
  const result = await saveBookingAvailabilityAction({
    slotMinutes: "30",
    bufferMinutes: "60",
    minNoticeMinutes: "120",
    weekdays: prefilled,
    daysOff: [],
  });

  assert.equal(result.error, null);
  assert.equal(updates[0].patch.booking_availability, null);
  assert.equal(updates[0].patch.booking_buffer_minutes, 60);
});

test("changing a weekday saves explicit availability even when it matches business hours", async () => {
  const prefilled = Object.fromEntries(
    Object.entries(OPEN_ALL_WEEK).map(([day, hours]) => [
      day,
      { enabled: true, start: hours.open, end: hours.close },
    ]),
  );
  const result = await saveBookingAvailabilityAction({
    slotMinutes: "30",
    bufferMinutes: "0",
    minNoticeMinutes: "30",
    weekdays: prefilled,
    daysOff: [],
    weekdaysChanged: true,
  });

  assert.equal(result.error, null);
  assert.deepEqual(updates[0].patch.booking_availability, {
    monday: { open: "09:00", close: "17:00" },
    tuesday: { open: "09:00", close: "17:00" },
    wednesday: { open: "09:00", close: "17:00" },
    thursday: { open: "09:00", close: "17:00" },
    friday: { open: "09:00", close: "17:00" },
    saturday: { open: "09:00", close: "17:00" },
    sunday: { open: "09:00", close: "17:00" },
  });
});

test("an invalid weekday time is refused with its field named", async () => {
  const result = await saveBookingAvailabilityAction({
    ...INPUT,
    weekdays: {
      ...WEEKDAYS,
      monday: { enabled: true, start: "17:00", end: "09:00" },
    },
  });

  assert.ok(result.error);
  assert.ok(result.fields.mondayEnd);
  assert.equal(updates.length, 0);
  assert.equal(audits.length, 0);
});
