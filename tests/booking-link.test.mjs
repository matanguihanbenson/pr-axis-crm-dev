import { test } from "bun:test";
import assert from "node:assert/strict";
import { bookingPageLink } from "@/lib/onboarding";

test("the booking link is the app origin plus the public booking path", () => {
  assert.equal(
    bookingPageLink("nvidia", "https://app.pr-axisdev.com"),
    "https://app.pr-axisdev.com/booking/nvidia",
  );
});

test("a trailing slash on the origin does not double up", () => {
  assert.equal(
    bookingPageLink("nvidia", "https://app.pr-axisdev.com/"),
    "https://app.pr-axisdev.com/booking/nvidia",
  );
  assert.equal(
    bookingPageLink("nvidia", "https://app.pr-axisdev.com///"),
    "https://app.pr-axisdev.com/booking/nvidia",
  );
});

test("the slug is used as given, including the reserved-word fallback", () => {
  assert.equal(
    bookingPageLink("manage-2", "http://localhost:3000"),
    "http://localhost:3000/booking/manage-2",
  );
});
