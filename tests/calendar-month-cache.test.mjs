import { test, mock } from "bun:test";
import assert from "node:assert/strict";
import {
  CALENDAR_MONTH_COPY,
  calendarMonthHref,
  createCalendarMonthLoader,
  isCalendarMonth,
  readCalendarMonthUrl,
} from "@/lib/calendar-month";

function appointment(overrides = {}) {
  return {
    id: "appt-1",
    tenant_id: "biz-a",
    contact_id: "contact-a",
    title: "Wash",
    starts_at: "2026-12-04T09:00:00.000Z",
    ends_at: "2026-12-04T10:00:00.000Z",
    booking_date: null,
    meeting_method: null,
    service_id: null,
    staff_user_id: null,
    staff_name: null,
    status: "booked",
    is_test: false,
    calendar_event_id: null,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

test("month keys and the URL keep the month and day, and refuse a bad month", () => {
  assert.equal(calendarMonthHref("2026-12"), "/calendar?view=month&month=2026-12");
  assert.equal(
    calendarMonthHref("2026-12", { day: "2026-12-04" }),
    "/calendar?view=month&month=2026-12&day=2026-12-04",
  );
  assert.equal(
    calendarMonthHref("2026-12", { day: "2027-01-04" }),
    "/calendar?view=month&month=2026-12",
  );
  assert.equal(
    calendarMonthHref("2026-12", { day: "2026-12-04", edit: "abc" }),
    "/calendar?view=month&month=2026-12&day=2026-12-04&edit=abc",
  );
  assert.deepEqual(
    readCalendarMonthUrl("http://localhost/calendar?view=month&month=2026-12&day=2026-12-04"),
    { month: "2026-12", day: "2026-12-04" },
  );
  assert.equal(readCalendarMonthUrl("http://localhost/calendar?view=week&week=2026-12-14"), null);
  assert.equal(readCalendarMonthUrl("http://localhost/calendar?view=month&month=1999-12"), null);
  assert.equal(readCalendarMonthUrl("http://localhost/calendar?view=month&month=2101-01"), null);
  assert.ok(isCalendarMonth("2026-12"));
  assert.ok(!isCalendarMonth("2026-13"));
  assert.ok(!isCalendarMonth("2026-1"));
  assert.ok(!isCalendarMonth(undefined));
});

test("a seen month comes from the cache with no second fetch", async () => {
  const requested = [];
  const loader = createCalendarMonthLoader(async (month) => {
    requested.push(month);
    return {
      ok: true,
      data: { month, appointments: [appointment()], names: { "contact-a": "Ana" }, upcoming: [] },
    };
  });

  const first = await loader.load("2026-12");
  assert.equal(first.ok, true);
  assert.equal(requested.length, 1);

  const second = await loader.load("2026-12");
  assert.equal(second.ok, true);
  assert.equal(requested.length, 1);
  assert.equal(loader.cached("2026-12")?.month, "2026-12");

  await loader.load("2027-01");
  await loader.load("2026-12");
  assert.deepEqual(requested, ["2026-12", "2027-01"]);

  const inflightRequested = [];
  const pendingLoader = createCalendarMonthLoader(async (month) => {
    inflightRequested.push(month);
    await Promise.resolve();
    return { ok: true, data: { month, appointments: [], names: {}, upcoming: [] } };
  });
  await Promise.all([pendingLoader.load("2027-02"), pendingLoader.load("2027-02")]);
  assert.equal(inflightRequested.length, 1);
});

test("a saved visit updates the cached month, its upcoming list and the names", async () => {
  const original = appointment();
  const loader = createCalendarMonthLoader(async () => {
    throw new Error("the cache should not fetch");
  });
  loader.seed({
    month: "2026-12",
    appointments: [original],
    names: { "contact-a": "Ana" },
    upcoming: [original],
  });

  loader.applySaved({
    appointments: [appointment({ status: "completed" })],
    today: "2026-12-01",
  });
  const updated = loader.cached("2026-12");
  assert.equal(updated.appointments.length, 1);
  assert.equal(updated.appointments[0].status, "completed");
  assert.equal(updated.upcoming.length, 1);
  assert.equal(updated.upcoming[0].status, "completed");

  const created = appointment({
    id: "appt-2",
    contact_id: "contact-b",
    starts_at: "2026-12-20T09:00:00.000Z",
    ends_at: "2026-12-20T10:00:00.000Z",
  });
  loader.applySaved({
    appointments: [created],
    contact: { id: "contact-b", name: "Bea" },
    today: "2026-12-01",
  });
  const afterCreate = loader.cached("2026-12");
  assert.equal(afterCreate.appointments.length, 2);
  assert.equal(afterCreate.names["contact-b"], "Bea");
  assert.ok(afterCreate.upcoming.some((row) => row.id === "appt-2"));

  loader.seed({ month: "2027-01", appointments: [], names: {}, upcoming: [] });
  loader.applySaved({
    appointments: [
      appointment({
        id: "appt-2",
        contact_id: "contact-b",
        starts_at: "2027-01-05T09:00:00.000Z",
        ends_at: "2027-01-05T10:00:00.000Z",
      }),
    ],
    contact: { id: "contact-b", name: "Bea" },
    today: "2026-12-01",
  });
  assert.equal(
    loader.cached("2026-12").appointments.some((row) => row.id === "appt-2"),
    false,
    "a moved visit leaves the old cached month",
  );
  assert.equal(
    loader.cached("2027-01").appointments.some((row) => row.id === "appt-2"),
    true,
    "a moved visit enters the new cached month",
  );
});

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
mock.module("@/lib/supabase/server", () => ({ getServerSupabase: async () => ({}) }));
mock.module("@/lib/supabase/admin", () => ({ getAdminSupabase: () => null }));
mock.module("@/lib/auth/modules", () => ({
  requireFeatureEnabled: async () => {},
  requireModuleEnabled: async () => {},
}));
mock.module("@/lib/n8n/triggers", () => ({
  triggerAppointmentCancelled: async () => ({ ok: true }),
  triggerAppointmentConfirmed: async () => ({ ok: true }),
  triggerJobDone: async () => ({ ok: true }),
  triggerNoShow: async () => ({ ok: true }),
}));
mock.module("@/lib/automations-hooks", () => ({
  fireAutomationTrigger: async () => ({ ok: true }),
  fireVisitReminderRescheduled: async () => ({ ok: true }),
}));
mock.module("@/lib/errors/log", () => ({
  logHealthEvent: async () => null,
  logAuditFailure: async () => {},
  failAction: async (_error, _context, fallback) =>
    fallback ?? "The change could not be saved. Try again.",
}));

let session = {
  ok: true,
  data: {
    userId: "user-a",
    email: "owner@example.test",
    profile: { id: "user-a", role: "client_admin" },
    tenant: { id: "biz-a", timezone: "UTC", work_word: "visit" },
    role: "client_admin",
    businesses: [],
  },
};
const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...sessionModule,
  getClientSession: async () => session,
  getEnabledFeatureKeys: async () => [],
}));

const readCalls = [];
mock.module("@/lib/db/calendar-month", () => ({
  CALENDAR_UPCOMING_LIMIT: 5,
  getCalendarMonthData: async (_supabase, tenantId, month) => {
    readCalls.push({ tenantId, month });
    return { ok: true, data: { month, appointments: [], names: {}, upcoming: [] } };
  },
}));

const { loadCalendarMonthAction } = await import("@/app/(client)/calendar/actions");
const { AppError } = await import("@/lib/errors");

test("the month request checks the session, refuses a bad month and never takes another business", async () => {
  readCalls.length = 0;

  const early = await loadCalendarMonthAction({ month: "1999-12" });
  assert.equal(early.ok, false);
  assert.equal(early.error, CALENDAR_MONTH_COPY.invalid);
  assert.equal(readCalls.length, 0, "a month before the range never reaches the database");

  const late = await loadCalendarMonthAction({ month: "2101-01" });
  assert.equal(late.ok, false);
  assert.equal(readCalls.length, 0, "a month after the range never reaches the database");

  const foreign = await loadCalendarMonthAction({ month: "2026-12", tenantId: "biz-b" });
  assert.equal(foreign.ok, false);
  assert.equal(readCalls.length, 0, "an extra business id on the request is refused");

  const good = await loadCalendarMonthAction({ month: "2026-12" });
  assert.equal(good.ok, true);
  assert.deepEqual(readCalls, [{ tenantId: "biz-a", month: "2026-12" }]);

  session = { ok: false, error: new AppError("CRM_UNAUTHORIZED") };
  const signedOut = await loadCalendarMonthAction({ month: "2026-12" });
  assert.equal(signedOut.ok, false);
  assert.equal(readCalls.length, 1, "a request without a session reads nothing");

  session = {
    ok: true,
    data: {
      userId: "user-a",
      email: "owner@example.test",
      profile: { id: "user-a", role: "client_admin" },
      tenant: { id: "biz-a", timezone: "UTC", work_word: "visit" },
      role: "client_admin",
      businesses: [],
    },
  };
});
