import { test } from "bun:test";
import assert from "node:assert/strict";
import { meetingMethodsFrom } from "@/lib/booking";
import { parseMeetingMethods } from "@/lib/booking-settings";

const EMPTY = { enabled: {}, details: {}, customLabel: "" };

function input(patch) {
  return { ...EMPTY, ...patch };
}

test("an enabled in person method keeps the typed address", () => {
  const parsed = parseMeetingMethods(
    input({ enabled: { in_person: true }, details: { in_person: "  12 Main St  " } }),
    "1 Office Way",
  );
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.values, [
    { id: "in_person", label: "In person", details: "12 Main St" },
  ]);
});

test("in person falls back to the business address", () => {
  const parsed = parseMeetingMethods(
    input({ enabled: { in_person: true } }),
    " 1 Office Way ",
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.values[0].details, "1 Office Way");
});

test("in person with no address anywhere is refused", () => {
  const parsed = parseMeetingMethods(input({ enabled: { in_person: true } }), null);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.fields.meeting_in_person, "Add the address customers should come to.");
});

test("a Meet link is required and has to be a link", () => {
  const missing = parseMeetingMethods(input({ enabled: { google_meet: true } }), null);
  assert.equal(missing.ok, false);
  assert.equal(missing.fields.meeting_google_meet, "Add the Google Meet link.");

  const wrong = parseMeetingMethods(
    input({ enabled: { google_meet: true }, details: { google_meet: "meet.example.com/x" } }),
    null,
  );
  assert.equal(wrong.ok, false);
  assert.equal(wrong.fields.meeting_google_meet, "Enter a link that starts with http.");
});

test("a phone call needs no details", () => {
  const parsed = parseMeetingMethods(input({ enabled: { phone: true } }), null);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.values, [{ id: "phone", label: "Phone call", details: "" }]);
});

test("a custom method needs a name and keeps its details", () => {
  const unnamed = parseMeetingMethods(input({ enabled: { custom: true } }), null);
  assert.equal(unnamed.ok, false);
  assert.equal(unnamed.fields.meeting_custom_label, "Give this method a name.");

  const parsed = parseMeetingMethods(
    input({
      enabled: { custom: true },
      details: { custom: "We will send a WhatsApp message." },
      customLabel: " WhatsApp ",
    }),
    null,
  );
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.values, [
    { id: "custom", label: "WhatsApp", details: "We will send a WhatsApp message." },
  ]);
});

test("a method that is off is not stored and its details are ignored", () => {
  const parsed = parseMeetingMethods(
    input({ enabled: { phone: true }, details: { zoom: "not a link at all" } }),
    null,
  );
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.values.map((method) => method.id), ["phone"]);
});

test("zero methods is refused", () => {
  const parsed = parseMeetingMethods(EMPTY, "1 Office Way");
  assert.equal(parsed.ok, false);
  assert.equal(parsed.error, "Turn on at least one way to meet.");
});

test("methods come back in the catalog order, not the form order", () => {
  const parsed = parseMeetingMethods(
    input({
      enabled: { zoom: true, phone: true },
      details: { zoom: "https://zoom.us/j/1" },
    }),
    null,
  );
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.values.map((method) => method.id), ["phone", "zoom"]);
});

test("stored methods drop entries with no known id or no label", () => {
  const methods = meetingMethodsFrom([
    { id: "zoom", label: "Zoom", details: "https://zoom.us/j/1" },
    { id: "carrier_pigeon", label: "Pigeon", details: "" },
    { id: "phone", label: "", details: "" },
    { id: "phone", label: " Phone call " },
    null,
    "zoom",
  ]);
  assert.deepEqual(methods, [
    { id: "zoom", label: "Zoom", details: "https://zoom.us/j/1" },
    { id: "phone", label: "Phone call", details: "" },
  ]);
  assert.deepEqual(meetingMethodsFrom(null), []);
  assert.deepEqual(meetingMethodsFrom({ id: "phone" }), []);
});
