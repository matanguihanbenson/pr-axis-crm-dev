import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  isMonthKey,
  monthKey,
  monthRange,
  shiftMonth,
  todayKey,
} from "@/lib/utils/calendar-week";
import { upcomingAppointments } from "@/features/appointment/schedule";

test("the month window covers exactly the displayed month", () => {
  const december = monthRange("2026-12");
  assert.equal(december.firstDay, "2026-12-01");
  assert.equal(december.lastDay, "2026-12-31");
  assert.equal(december.from, "2026-12-01T00:00:00.000Z");
  assert.equal(december.to, "2026-12-31T23:59:59.999Z");
  assert.ok(december.weeks.flat().includes("2026-12-31"));

  const february = monthRange("2027-02");
  assert.equal(february.lastDay, "2027-02-28");
  assert.equal(
    february.weeks.flat().filter((day) => day.startsWith("2027-02")).length,
    28,
  );
});

test("the grid runs Monday first and pads with the adjacent months", () => {
  const { weeks } = monthRange("2026-12");
  assert.equal(new Date("2026-12-01T00:00:00Z").getUTCDay(), 2);
  assert.equal(weeks.length, 5);
  assert.equal(weeks[0][0], "2026-11-30");
  assert.equal(weeks[0][6], "2026-12-06");
  assert.equal(weeks[4][6], "2027-01-03");
  for (const week of weeks) assert.equal(week.length, 7);
});

test("month navigation crosses the year boundary", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-06", 7), "2027-01");
  assert.ok(isMonthKey("2026-12"));
  assert.ok(!isMonthKey("2026-13"));
  assert.ok(!isMonthKey("2026-1"));
  assert.ok(!isMonthKey(undefined));
});

test("the default month and today are date keys", () => {
  assert.equal(monthKey(new Date("2026-12-04T10:00:00Z")), "2026-12");
  assert.equal(todayKey(new Date("2026-12-04T10:00:00Z")), "2026-12-04");
});

test("upcoming bookings start at the given day and stop at the limit", () => {
  const make = (id, starts_at) => ({
    id,
    tenant_id: "t",
    contact_id: "c",
    title: "Booking",
    starts_at,
    ends_at: null,
    booking_date: null,
    status: "booked",
    is_test: false,
    calendar_event_id: null,
    created_at: "",
    updated_at: "",
  });

  const rows = [
    make("past", "2026-12-01T09:00:00.000Z"),
    make("later", "2026-12-09T09:00:00.000Z"),
    make("today", "2026-12-04T15:00:00.000Z"),
    make("sooner", "2026-12-06T10:00:00.000Z"),
  ];

  assert.deepEqual(
    upcomingAppointments(rows, "2026-12-04", 5).map((row) => row.id),
    ["today", "sooner", "later"],
  );
  assert.deepEqual(
    upcomingAppointments(rows, "2026-12-04", 2).map((row) => row.id),
    ["today", "sooner"],
  );
});
