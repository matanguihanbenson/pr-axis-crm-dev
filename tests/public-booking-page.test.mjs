import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  bookingDateLabel,
  bookingHoursSummary,
  upcomingBookingDaysOff,
} from "@/lib/booking";
import {
  BOOKING_CONFIRMATION,
  BOOKING_NO_FIT,
  BOOKING_NO_HOURS,
  BOOKING_SLOT_TAKEN,
} from "@/lib/booking-link";

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

function weekHours(openDays, open = "09:00", close = "17:00") {
  return Object.fromEntries(
    DAYS.map((day) => [
      day,
      openDays.includes(day)
        ? { closed: false, open, close }
        : { closed: true, open, close },
    ]),
  );
}

test("the owner hours line groups weekdays with the same hours", () => {
  const summary = bookingHoursSummary(
    weekHours(["monday", "tuesday", "wednesday", "thursday", "friday"]),
    null,
  );
  assert.equal(summary, "Available Monday to Friday, 9:00 to 17:00");

  const custom = bookingHoursSummary(
    weekHours(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"], "09:00", "17:00"),
    {
      monday: { open: "09:00", close: "17:00" },
      tuesday: { open: "09:00", close: "17:00" },
      wednesday: { open: "09:00", close: "17:00" },
      thursday: { open: "09:00", close: "17:00" },
      friday: { open: "09:00", close: "17:00" },
      saturday: { open: "10:00", close: "14:00" },
    },
  );
  assert.equal(
    custom,
    "Available Monday to Friday, 9:00 to 17:00; Saturday, 10:00 to 14:00",
  );
});

test("the owner hours line handles every day and no set hours", () => {
  const everyDay = Object.fromEntries(
    DAYS.map((day) => [day, { open: "09:00", close: "17:00" }]),
  );
  assert.equal(
    bookingHoursSummary(null, everyDay),
    "Available every day, 9:00 to 17:00",
  );

  assert.equal(bookingHoursSummary(null, null), null);
  assert.equal(bookingHoursSummary(weekHours([]), null), null);
  assert.equal(bookingHoursSummary(null, {}), null);
});

test("upcoming days off are filtered by today and sorted by date", () => {
  const daysOff = [
    { date: "2027-01-02", note: "" },
    { date: "2026-12-01", note: "Past" },
    { date: "2026-12-25", note: "Holiday" },
    { date: "2026-12-18", note: "Today" },
  ];
  assert.deepEqual(upcomingBookingDaysOff(daysOff, "2026-12-18"), [
    { date: "2026-12-18", note: "Today" },
    { date: "2026-12-25", note: "Holiday" },
    { date: "2027-01-02", note: "" },
  ]);
});

test("a day off date reads as a plain date label", () => {
  assert.equal(bookingDateLabel("2026-12-25"), "Friday, December 25, 2026");
  assert.equal(bookingDateLabel("2027-01-02"), "Saturday, January 2, 2027");
});

test("the public booking lines keep their exact wording", () => {
  assert.equal(BOOKING_NO_HOURS, "The owner has not set hours yet. Ask them for a time.");
  assert.equal(BOOKING_NO_FIT, "No times fit the owner's hours in this range. Try another day.");
  assert.equal(BOOKING_SLOT_TAKEN, "That time is no longer available. Choose another time.");
  assert.equal(BOOKING_CONFIRMATION, "Booked. You will get a message from us before the visit.");
});
