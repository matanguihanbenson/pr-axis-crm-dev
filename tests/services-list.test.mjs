import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SERVICES_EMPTY,
  parseServicesAvailability,
  servicesEmptyLine,
} from "@/lib/services-words";

test("availability only accepts offered and inactive", () => {
  assert.equal(parseServicesAvailability("offered"), "offered");
  assert.equal(parseServicesAvailability("inactive"), "inactive");
  assert.equal(parseServicesAvailability("archived"), "");
  assert.equal(parseServicesAvailability(null), "");
  assert.equal(parseServicesAvailability(undefined), "");
});

test("empty lines use plain words for no services, no matches and each filter", () => {
  assert.equal(servicesEmptyLine({ total: 0 }), SERVICES_EMPTY.page);
  assert.equal(
    servicesEmptyLine({ total: 5, query: "wash" }),
    "No services match that search.",
  );
  assert.equal(servicesEmptyLine({ total: 5, availability: "offered" }), "No services are offered yet.");
  assert.equal(
    servicesEmptyLine({ total: 5, availability: "inactive" }),
    "No services are marked no longer offered.",
  );
  assert.equal(
    servicesEmptyLine({ total: 5, query: "wash", availability: "inactive" }),
    "No services match that search.",
  );
  assert.equal(servicesEmptyLine({ total: 5 }), SERVICES_EMPTY.page);
});

test("the Services list uses count, search, availability filter, month count and 44 px targets", () => {
  const toolbar = readFileSync("components/client/services/ServicesToolbar.tsx", "utf8");
  const content = readFileSync("components/client/services/ServicesContent.tsx", "utf8");
  const page = readFileSync("app/(client)/services/page.tsx", "utf8");
  const db = readFileSync("lib/db/services.ts", "utf8");

  assert.match(toolbar, /listCountLine\(/);
  assert.match(toolbar, /one: "service"/);
  assert.match(toolbar, /label="Search services"/);
  assert.match(toolbar, /placeholder="Service name"/);
  assert.match(toolbar, /label="Availability"/);
  assert.match(toolbar, /Offered/);
  assert.match(toolbar, /No longer offered/);
  assert.match(toolbar, /Clear filters/);
  assert.match(toolbar, /min-h-11/);
  assert.match(content, /<ServicesToolbar/);
  assert.match(content, /servicesEmptyLine/);
  assert.match(content, /Completed this month/);
  assert.match(content, /monthCompleted/);
  assert.match(content, /min-h-11/);
  assert.match(content, /rowHref=\{detailHref\}/);
  assert.match(page, /params\.q/);
  assert.match(page, /parseServicesAvailability/);
  assert.match(page, /search: query/);
  assert.match(page, /availability,/);
  assert.match(db, /year_bookings:appointments\(count\)/);
  assert.match(db, /month_completed:appointments\(count\)/);
  assert.match(db, /month_completed\.status/);
  assert.match(db, /ilike\("name"/);
});
