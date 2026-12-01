import { test } from "bun:test";
import assert from "node:assert/strict";
import { can } from "@/lib/auth/roles";
import { parseBookingSettings } from "@/lib/booking-settings";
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

test("the shared parser accepts the booking fields and keeps a wider window for the builder to clamp", () => {
  const parsed = parseBookingSettings(
    {
      ...BASE,
      slotMinutes: "60",
      maxPerHour: "10",
      maxPerDay: "",
      windowStart: "08:00",
      windowEnd: "18:00",
    },
    OPEN_ALL_WEEK,
  );
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.values, {
    slotMinutes: 60,
    maxPerHour: 10,
    maxPerDay: null,
    windowStart: "08:00",
    windowEnd: "18:00",
  });
});

test("the shared parser rejects every invalid capacity input without storing anything", () => {
  const cases = [
    [{ ...BASE, slotMinutes: "45" }, "slotMinutes"],
    [{ ...BASE, maxPerHour: "0" }, "maxPerHour"],
    [{ ...BASE, maxPerDay: "1.5" }, "maxPerDay"],
    [{ ...BASE, windowStart: "16:00", windowEnd: "09:00" }, "windowEnd"],
    [{ ...BASE, windowStart: "18:00", windowEnd: "20:00" }, "windowStart"],
    [{ ...BASE, windowStart: "09:00" }, "windowStart"],
  ];

  for (const [input, field] of cases) {
    const parsed = parseBookingSettings(input, OPEN_ALL_WEEK);
    assert.equal(parsed.ok, false, JSON.stringify(input));
    assert.ok(parsed.fields[field], `${field} must be named`);
  }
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
