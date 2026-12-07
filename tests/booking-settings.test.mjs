import { test } from "bun:test";
import assert from "node:assert/strict";
import { can } from "@/lib/auth/roles";
import { parseBookingIntro, parseBookingSettings } from "@/lib/booking-settings";
import { buildNav, getModule } from "@/lib/modules";

const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

const BASE = {
  slotMinutes: "30",
  maxPerHour: "",
  maxPerDay: "",
  windowStart: "",
  windowEnd: "",
};

test("the shared parser accepts a window that fits inside every open day", () => {
  const parsed = parseBookingSettings(
    {
      ...BASE,
      slotMinutes: "60",
      maxPerHour: "10",
      maxPerDay: "",
      windowStart: "09:00",
      windowEnd: "17:00",
    },
    OPEN_ALL_WEEK,
  );
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.values, {
    slotMinutes: 60,
    maxPerHour: 10,
    maxPerDay: null,
    windowStart: "09:00",
    windowEnd: "17:00",
  });
});

test("a window that extends past one open day is refused instead of stored wider", () => {
  const hours = {
    ...OPEN_ALL_WEEK,
    saturday: { closed: false, open: "10:00", close: "14:00" },
  };

  const tooWide = parseBookingSettings(
    { ...BASE, windowStart: "09:00", windowEnd: "17:00" },
    hours,
  );
  assert.equal(tooWide.ok, false);
  assert.ok(tooWide.fields.windowStart);
  assert.ok(tooWide.fields.windowEnd);

  const fits = parseBookingSettings(
    { ...BASE, windowStart: "10:00", windowEnd: "14:00" },
    hours,
  );
  assert.equal(fits.ok, true);
  assert.equal(fits.values.windowStart, "10:00");
  assert.equal(fits.values.windowEnd, "14:00");
});

test("a window cannot be saved when no day is open", () => {
  const closed = Object.fromEntries(
    Object.keys(OPEN_ALL_WEEK).map((day) => [
      day,
      { closed: true, open: "09:00", close: "17:00" },
    ]),
  );
  const parsed = parseBookingSettings(
    { ...BASE, windowStart: "09:00", windowEnd: "17:00" },
    closed,
  );
  assert.equal(parsed.ok, false);
  assert.ok(parsed.fields.windowStart);
});

test("the shared parser rejects every invalid capacity input without storing anything", () => {
  const cases = [
    [{ ...BASE, slotMinutes: "45" }, "slotMinutes"],
    [{ ...BASE, maxPerHour: "0" }, "maxPerHour"],
    [{ ...BASE, maxPerDay: "1.5" }, "maxPerDay"],
    [{ ...BASE, windowStart: "16:00", windowEnd: "09:00" }, "windowEnd"],
    [{ ...BASE, windowStart: "08:00", windowEnd: "18:00" }, "windowStart"],
    [{ ...BASE, windowStart: "18:00", windowEnd: "20:00" }, "windowStart"],
    [{ ...BASE, windowStart: "09:00" }, "windowStart"],
  ];

  for (const [input, field] of cases) {
    const parsed = parseBookingSettings(input, OPEN_ALL_WEEK);
    assert.equal(parsed.ok, false, JSON.stringify(input));
    assert.ok(parsed.fields[field], `${field} must be named`);
  }
});

test("the intro is trimmed, empty is allowed, and the limit is enforced", () => {
  const blank = parseBookingIntro("   ");
  assert.equal(blank.ok, true);
  assert.equal(blank.value, "");

  const trimmed = parseBookingIntro("  Come a little early.  ");
  assert.equal(trimmed.ok, true);
  assert.equal(trimmed.value, "Come a little early.");

  const long = parseBookingIntro("a".repeat(301));
  assert.equal(long.ok, false);
  assert.ok(long.fields.bookingIntro);
});

test("the Owner capability is the save gate and Staff does not have it", () => {
  assert.equal(can("client_admin", "settings.write"), true);
  assert.equal(can("client_user", "settings.write"), false);
});

test("the Booking and Appointments link follows the module, not a feature", () => {
  assert.equal(getModule("booking_page").routes[0].href, "/booking");
  assert.equal(getModule("booking_page").routes[0].featureId, undefined);

  const on = buildNav(["booking_page"], []);
  assert.ok(on.some((route) => route.href === "/booking"));

  const off = buildNav([], []);
  assert.ok(!off.some((route) => route.href === "/booking"));
});
