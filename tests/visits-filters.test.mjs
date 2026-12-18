import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  VISITS_SEARCH_MAX_LENGTH,
  knownVisitFilterId,
  parseVisitStatusFilter,
  visitStatusFilterLabel,
  visitsPageHref,
  visitsSearchText,
} from "@/lib/visits-words";

test("a search longer than 120 characters keeps its first 120 characters", () => {
  const long = `  ${"a".repeat(150)}  `;
  assert.equal(visitsSearchText(long), "a".repeat(VISITS_SEARCH_MAX_LENGTH));
  assert.equal(visitsSearchText("  wash  "), "wash");
  assert.equal(visitsSearchText(undefined), "");
});

test("an unknown staff or service id is left out of the filters and URL", () => {
  const knownStaff = "11111111-1111-4111-8111-111111111111";
  const unknownStaff = "22222222-2222-4222-8222-222222222222";
  const knownService = "33333333-3333-4333-8333-333333333333";
  const unknownService = "44444444-4444-4444-8444-444444444444";

  const staffUserId = knownVisitFilterId(unknownStaff, [knownStaff]);
  const serviceId = knownVisitFilterId(unknownService, [knownService]);
  assert.equal(staffUserId, null);
  assert.equal(serviceId, null);
  assert.equal(knownVisitFilterId(knownStaff, [knownStaff]), knownStaff);
  assert.equal(knownVisitFilterId(knownService, [knownService]), knownService);
  assert.equal(knownVisitFilterId("not-a-uuid", [knownStaff]), null);

  assert.equal(
    visitsPageHref({ view: "upcoming", q: "wash", staffUserId, serviceId }),
    "/visits?q=wash",
  );
  assert.equal(
    visitsPageHref({ view: "past", q: "wash", staffUserId: knownStaff, serviceId: knownService }),
    `/visits?view=past&q=wash&staff=${knownStaff}&service=${knownService}`,
  );
});

test("status and range filters stay in the Visits URL", () => {
  assert.equal(parseVisitStatusFilter("upcoming"), "upcoming");
  assert.equal(parseVisitStatusFilter("coming-up"), "upcoming");
  assert.equal(parseVisitStatusFilter("completed"), "completed");
  assert.equal(parseVisitStatusFilter("cancelled"), "cancelled");
  assert.equal(parseVisitStatusFilter("nope"), null);
  assert.equal(visitStatusFilterLabel("completed"), "Completed visits");
  assert.equal(visitStatusFilterLabel("upcoming"), "Visits coming up");
  assert.equal(visitStatusFilterLabel("cancelled"), "Cancelled visits");

  assert.equal(
    visitsPageHref({ view: "past", rangeSlug: "this-month", statusFilter: "completed" }),
    "/visits?view=past&range=this-month&status=completed",
  );
  assert.equal(
    visitsPageHref({ view: "upcoming", statusFilter: "cancelled", page: 2 }),
    "/visits?status=cancelled&page=2",
  );
  assert.equal(
    visitsPageHref({ view: "past", rangeSlug: "this-quarter", statusFilter: null }),
    "/visits?view=past&range=this-quarter",
  );
});
