import { test } from "bun:test";
import assert from "node:assert/strict";
import { buildBookingDays } from "@/lib/booking";

const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

const SETTINGS = {
  slotMinutes: 30,
  maxPerHour: null,
  maxPerDay: null,
  windowStart: null,
  windowEnd: null,
};

function month(now, key) {
  return buildBookingDays(OPEN_ALL_WEEK, "UTC", { starts: [], dates: [] }, SETTINGS, now, key);
}

test("the current month starts today and ends on its last day", () => {
  const days = month(new Date("2026-12-04T08:00:00.000Z"), "2026-12");

  assert.equal(days[0].date, "2026-12-04", "past days are left out");
  assert.equal(days.at(-1).date, "2026-12-31");
  assert.equal(days.length, 28);
});

test("February is read on its own and never borrows March", () => {
  const days = month(new Date("2027-01-15T08:00:00.000Z"), "2027-02");

  assert.equal(days[0].date, "2027-02-01");
  assert.equal(days.at(-1).date, "2027-02-28");
  assert.equal(days.length, 28);
});

test("December to January crosses the year", () => {
  const days = month(new Date("2026-12-20T08:00:00.000Z"), "2027-01");

  assert.equal(days[0].date, "2027-01-01");
  assert.equal(days.at(-1).date, "2027-01-31");
});

test("a month already past returns no days", () => {
  const days = month(new Date("2027-01-05T08:00:00.000Z"), "2026-12");

  assert.deepEqual(days, []);
});

test("a slot carries its clock hour's remaining count", () => {
  const days = buildBookingDays(
    OPEN_ALL_WEEK,
    "UTC",
    { starts: ["2026-12-07T09:00:00.000Z"], dates: [] },
    { ...SETTINGS, maxPerHour: 3 },
    new Date("2026-12-04T08:00:00.000Z"),
    "2026-12",
  );

  const slot = days
    .find((day) => day.date === "2026-12-07")
    ?.slots.find((entry) => entry.start === "2026-12-07T09:30:00.000Z");

  assert.ok(slot, "the 9:30 slot is open");
  assert.equal(slot.remaining, 2, "one of the three places in the hour is taken");
});
