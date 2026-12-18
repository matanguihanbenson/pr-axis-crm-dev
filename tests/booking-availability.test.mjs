import { test } from "bun:test";
import assert from "node:assert/strict";
import { buildBookingDays } from "@/lib/booking";

const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

const BASE = {
  slotMinutes: 30,
  maxPerHour: 1,
  maxPerDay: null,
  windowStart: null,
  windowEnd: null,
};

const NOW = new Date("2026-12-01T08:00:00.000Z");

function daysFor(settings, { storedHours = OPEN_ALL_WEEK, timeZone = "UTC", counts, now = NOW, month = "2026-12" } = {}) {
  return buildBookingDays(
    storedHours,
    timeZone,
    counts ?? { starts: [], dates: [] },
    { ...BASE, ...settings },
    now,
    month,
  );
}

function startsFor(days, date) {
  return (days.find((day) => day.date === date)?.slots ?? []).map((slot) => slot.start);
}

test("owner weekday hours filter the offered days and times", () => {
  const days = daysFor({ availability: { monday: { open: "09:00", close: "11:00" } } });

  assert.deepEqual(
    days.map((day) => day.date),
    ["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"],
    "only Mondays are offered, even though business hours are open all week",
  );
  assert.deepEqual(
    days[0].slots.map((slot) => slot.label),
    ["9:00 AM", "9:30 AM", "10:00 AM", "10:30 AM"],
    "the last slot ends by the owner end time",
  );

  const allOff = daysFor({ availability: {} });
  assert.deepEqual(allOff, [], "a saved rule with every weekday off offers no days");
});

test("buffer after each booking keeps adjacent times clear of an existing booking and end time", () => {
  const days = daysFor(
    {
      availability: { monday: { open: "09:00", close: "12:00" } },
      bufferMinutes: 15,
    },
    {
      counts: {
        starts: ["2026-12-07T10:00:00.000Z"],
        ends: ["2026-12-07T10:30:00.000Z"],
        dates: [],
      },
    },
  );

  assert.deepEqual(
    startsFor(days, "2026-12-07"),
    ["2026-12-07T09:00:00.000Z", "2026-12-07T11:00:00.000Z"],
    "9:30 and 10:30 collide with the buffer, and 11:30 would run past closing with the buffer",
  );
});

test("minimum notice moves the earliest offered slot", () => {
  const settings = {
    availability: { monday: { open: "09:00", close: "12:00" } },
    minNoticeMinutes: 120,
  };
  const monday = new Date("2026-12-07T08:00:00.000Z");
  const days = daysFor(settings, { now: monday });

  const starts = startsFor(days, "2026-12-07");
  assert.ok(!starts.includes("2026-12-07T09:00:00.000Z"), "9:00 is too soon");
  assert.ok(!starts.includes("2026-12-07T09:30:00.000Z"), "9:30 is too soon");
  assert.ok(starts.includes("2026-12-07T10:00:00.000Z"), "10:00 is two hours away");
});

test("days off remove the whole day and leave other days of the same weekday open", () => {
  const days = daysFor({
    availability: {
      monday: { open: "09:00", close: "10:00" },
      tuesday: { open: "09:00", close: "10:00" },
    },
    daysOff: [
      { date: "2026-12-07", note: "Holiday" },
      { date: "2026-12-08", note: "" },
    ],
  });
  const dates = days.map((day) => day.date);

  assert.ok(!dates.includes("2026-12-07"), "the Monday holiday is off");
  assert.ok(!dates.includes("2026-12-08"), "a day off without a note is still off");
  assert.ok(dates.includes("2026-12-14"), "the next Monday stays open");
  assert.ok(dates.includes("2026-12-15"), "the next Tuesday stays open");
});

test("the rule uses the business timezone for weekdays, hours, and days off", () => {
  const days = daysFor(
    {
      availability: { monday: { open: "09:00", close: "10:00" } },
      daysOff: [{ date: "2026-12-14", note: "Travel" }],
    },
    {
      timeZone: "America/New_York",
      now: new Date("2026-12-01T08:00:00.000Z"),
    },
  );

  assert.ok(!days.some((day) => day.date === "2026-12-14"), "the day off is the business date");
  assert.deepEqual(
    startsFor(days, "2026-12-07"),
    ["2026-12-07T14:00:00.000Z", "2026-12-07T14:30:00.000Z"],
    "Monday 09:00 in New York is 14:00 UTC in December",
  );
});

test("nothing set keeps today's business-hours behaviour, 30 minute notice, and booked exclusions", () => {
  const days = daysFor(
    {},
    {
      counts: {
        starts: ["2026-12-07T10:00:00.000Z"],
        dates: [],
      },
      now: new Date("2026-12-06T08:00:00.000Z"),
    },
  );

  const monday = startsFor(days, "2026-12-07");
  assert.ok(monday.includes("2026-12-07T09:00:00.000Z"), "the old 9:00 slot is still offered");
  assert.ok(!monday.includes("2026-12-07T10:00:00.000Z"), "a booked slot is excluded");
  assert.ok(monday.includes("2026-12-07T10:30:00.000Z"), "the next slot stays open");
  assert.ok(monday.includes("2026-12-07T16:30:00.000Z"), "the old last slot is still offered");

  const soon = daysFor(
    {},
    {
      now: new Date("2026-12-07T08:45:00.000Z"),
      month: "2026-12",
    },
  );
  assert.ok(
    !startsFor(soon, "2026-12-07").includes("2026-12-07T09:00:00.000Z"),
    "the old 30 minute minimum notice still applies",
  );
  assert.ok(
    startsFor(soon, "2026-12-07").includes("2026-12-07T09:30:00.000Z"),
    "9:30 is 45 minutes away",
  );
});
