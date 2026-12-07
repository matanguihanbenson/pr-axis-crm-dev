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
mock.module("@/lib/auth/admin-context", () => ({
  requireAdminContext: async () => ({
    session: { userId: "admin-1", profile: { role: "praxis_admin" } },
    supabase: admin,
  }),
}));
mock.module("@/lib/supabase/admin", () => ({ getAdminSupabase: () => admin }));

const tenantsModule = await import("@/lib/db/tenants");
mock.module("@/lib/db/tenants", () => ({
  ...tenantsModule,
  getTenantById: async () => ({ ok: true, data: { ...tenantRow } }),
}));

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

const { saveBookingSettingsAction } = await import("@/app/(client)/booking/actions");
const { saveBookingCapacitySettings } = await import("@/app/(admin)/admin/clients/actions");

function signIn(role = "client_admin") {
  currentSession = {
    ok: true,
    data: { tenant: { ...tenantRow }, role, userId: "user-1" },
  };
}

function form(values) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, String(value));
  return data;
}

const BASE = {
  slotMinutes: "30",
  phone_enabled: "on",
  maxPerHour: "",
  maxPerDay: "",
  windowStart: "",
  windowEnd: "",
};

beforeEach(() => {
  Object.assign(tenantRow, {
    booking_slot_minutes: 30,
    booking_max_per_hour: 1,
    booking_max_per_day: null,
    booking_window_start: null,
    booking_window_end: null,
    booking_intro: "",
  });
  signIn();
  updates = [];
  audits = [];
});

test("an Owner save writes the tenant row and one audit row with before, after and the client source", async () => {
  const result = await saveBookingSettingsAction(
    { error: null, notice: null, fields: {} },
    form({
      ...BASE,
      slotMinutes: "60",
      maxPerHour: "5",
      maxPerDay: "3",
      windowStart: "09:00",
      windowEnd: "16:00",
    }),
  );

  assert.equal(result.error, null);
  assert.equal(result.notice, "Your settings are saved.");
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0].patch, {
    booking_slot_minutes: 60,
    booking_max_per_hour: 5,
    booking_max_per_day: 3,
    booking_window_start: "09:00",
    booking_window_end: "16:00",
    booking_meeting_methods: [{ id: "phone", label: "Phone call", details: "" }],
    booking_intro: "",
    updated_at: updates[0].patch.updated_at,
  });
  assert.equal(updates[0].column, "id");
  assert.equal(updates[0].value, "tenant-a");

  assert.equal(audits.length, 1);
  assert.equal(audits[0].tenantId, "tenant-a");
  assert.equal(audits[0].actorId, "user-1");
  assert.equal(audits[0].actorRole, "client_admin");
  assert.equal(audits[0].detail.source, "client");
  assert.equal(audits[0].detail.before.maxPerHour, 1);
  assert.equal(audits[0].detail.after.maxPerHour, 5);
});

test("the intro is trimmed, stored with the save and audited", async () => {
  const result = await saveBookingSettingsAction(
    { error: null, notice: null, fields: {} },
    form({ ...BASE, bookingIntro: "  Come a little early.  " }),
  );

  assert.equal(result.error, null, String(result.error));
  assert.equal(updates[0].patch.booking_intro, "Come a little early.");
  assert.equal(audits[0].detail.before.intro, "");
  assert.equal(audits[0].detail.after.intro, "Come a little early.");
});

test("an intro over the limit is refused with its field named", async () => {
  const result = await saveBookingSettingsAction(
    { error: null, notice: null, fields: {} },
    form({ ...BASE, bookingIntro: "a".repeat(301) }),
  );
  assert.ok(result.error);
  assert.ok(result.fields.bookingIntro);
  assert.equal(updates.length, 0);
  assert.equal(audits.length, 0);
});

test("a saved window is stored inside every open day", async () => {
  const saved = await saveBookingSettingsAction(
    { error: null, notice: null, fields: {} },
    form({ ...BASE, windowStart: "09:00", windowEnd: "17:00" }),
  );
  assert.equal(saved.error, null);
  assert.equal(updates.length, 1);
  assert.equal(tenantRow.booking_window_start, "09:00");
  assert.equal(tenantRow.booking_window_end, "17:00");

  const openDays = Object.values(tenantRow.business_hours).filter((day) => !day.closed);
  assert.ok(
    openDays.every(
      (day) =>
        tenantRow.booking_window_start >= day.open &&
        tenantRow.booking_window_end <= day.close,
    ),
    "the stored window fits every open day",
  );

  const tooWide = await saveBookingSettingsAction(
    { error: null, notice: null, fields: {} },
    form({ ...BASE, windowStart: "08:00", windowEnd: "18:00" }),
  );
  assert.ok(tooWide.error);
  assert.ok(tooWide.fields.windowStart);
  assert.equal(updates.length, 1, "the refused save wrote nothing");
  assert.equal(tenantRow.booking_window_start, "09:00", "the stored value did not widen");
  assert.equal(tenantRow.booking_window_end, "17:00");
});

test("a Staff save is refused before any write or audit row", async () => {
  signIn("client_user");
  const result = await saveBookingSettingsAction(
    { error: null, notice: null, fields: {} },
    form({ ...BASE, maxPerHour: "10" }),
  );

  assert.ok(result.error);
  assert.equal(updates.length, 0);
  assert.equal(audits.length, 0);
});

test("a forged tenant id cannot move the save off the session tenant", async () => {
  const result = await saveBookingSettingsAction(
    { error: null, notice: null, fields: {} },
    form({ ...BASE, tenantId: "tenant-b", maxPerHour: "10" }),
  );

  assert.equal(result.error, null);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].value, "tenant-a");
  assert.equal(audits[0].tenantId, "tenant-a");
});

test("the admin save still writes, and the later side wins with both audit rows recorded", async () => {
  const owner = await saveBookingSettingsAction(
    { error: null, notice: null, fields: {} },
    form({ ...BASE, maxPerHour: "10" }),
  );
  assert.equal(owner.error, null);

  const adminResult = await saveBookingCapacitySettings(
    { error: null, notice: null, fields: {} },
    form({ ...BASE, tenantId: "tenant-a", maxPerHour: "5" }),
  );
  assert.equal(adminResult.error, null);
  assert.equal(adminResult.notice, "Booking settings saved.");
  assert.equal(tenantRow.booking_max_per_hour, 5);

  assert.equal(audits.length, 2);
  assert.equal(audits[0].detail.source, "client");
  assert.equal(audits[0].detail.after.maxPerHour, 10);
  assert.equal(audits[1].detail.source, "admin");
  assert.equal(audits[1].detail.before.maxPerHour, 10);
  assert.equal(audits[1].detail.after.maxPerHour, 5);
  assert.equal(audits[1].actorId, "admin-1");
  assert.equal(audits[1].actorRole, "praxis_admin");
});

test("the admin save uses the same invalid-value refusal as the owner save", async () => {
  const result = await saveBookingCapacitySettings(
    { error: null, notice: null, fields: {} },
    form({ ...BASE, tenantId: "tenant-a", windowStart: "18:00", windowEnd: "20:00" }),
  );
  assert.ok(result.error);
  assert.ok(result.fields.windowStart);
  assert.equal(updates.length, 0);
  assert.equal(audits.length, 0);
});

test("invalid values are refused with the field message and store nothing", async () => {
  for (const [input, field] of [
    [{ ...BASE, slotMinutes: "45" }, "slotMinutes"],
    [{ ...BASE, maxPerHour: "0" }, "maxPerHour"],
    [{ ...BASE, maxPerDay: "1.5" }, "maxPerDay"],
    [{ ...BASE, windowStart: "16:00", windowEnd: "09:00" }, "windowEnd"],
    [{ ...BASE, windowStart: "08:00", windowEnd: "18:00" }, "windowStart"],
    [{ ...BASE, windowStart: "18:00", windowEnd: "20:00" }, "windowStart"],
  ]) {
    updates = [];
    audits = [];
    const result = await saveBookingSettingsAction(
      { error: null, notice: null, fields: {} },
      form(input),
    );
    assert.ok(result.error, JSON.stringify(input));
    assert.ok(result.fields[field], `${field} must be named`);
    assert.equal(updates.length, 0, JSON.stringify(input));
    assert.equal(audits.length, 0, JSON.stringify(input));
  }
});
