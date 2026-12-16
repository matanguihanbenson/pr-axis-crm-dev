import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  VISITS_SEARCH_MAX_LENGTH,
  knownVisitFilterId,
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
