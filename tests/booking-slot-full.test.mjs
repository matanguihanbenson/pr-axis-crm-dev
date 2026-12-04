import { test } from "bun:test";
import assert from "node:assert/strict";
import { buildBookingDays } from "@/lib/booking";

const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

const DATE = "2026-12-03";
const NINE = `${DATE}T09:00:00.000Z`;
const NINE_THIRTY = `${DATE}T09:30:00.000Z`;

test("a taken 9:00 is full while 9:30 stays open at max per hour 1", () => {
  const days = buildBookingDays(
    OPEN_ALL_WEEK,
    "UTC",
    { starts: [NINE], dates: [] },
    {
      slotMinutes: 30,
      maxPerHour: 1,
      maxPerDay: null,
      windowStart: null,
      windowEnd: null,
    },
    new Date("2026-12-01T08:00:00.000Z"),
  );

  const day = days.find((entry) => entry.date === DATE);
  assert.ok(day, "the open day is offered");
  assert.equal(day.hourRequired, true, "max per hour 1 uses the time view");
  assert.equal(day.full, false, "one booking does not fill the day");

  const nineOClock = day.hours.find((entry) => entry.hour === 9);
  assert.ok(nineOClock, "9:00 hour is present");
  assert.equal(
    nineOClock.full,
    false,
    "the hour stays open because 9:30 is still free",
  );

  const nine = nineOClock.slots.find((slot) => slot.start === NINE);
  const nineThirty = nineOClock.slots.find((slot) => slot.start === NINE_THIRTY);
  assert.ok(nine, "9:00 remains in the hour for its disabled button");
  assert.ok(nineThirty, "9:30 is present");

  assert.equal(nine.full, true, "the booked 9:00 slot carries full");
  assert.equal(nineThirty.full, false, "9:30 remains open at max per hour 1");
  assert.ok(
    !day.slots.some((slot) => slot.start === NINE),
    "a full 9:00 is not offered as a bookable slot",
  );
  assert.ok(
    day.slots.some((slot) => slot.start === NINE_THIRTY),
    "9:30 is offered as a bookable slot",
  );
});
