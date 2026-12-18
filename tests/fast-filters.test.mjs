import { test } from "bun:test";
import assert from "node:assert/strict";

  const {
    matchesOpportunity,
    openPipelineCards,
    pipelineTags,
    wonSummary,
  } = await import("@/lib/db/opportunities-board");

const NOW = new Date("2026-12-15T12:00:00Z").getTime();

function card(overrides = {}) {
  return {
    id: "card-1",
    title: "Website rebuild",
    stage_id: "stage-open",
    tags: ["vip", "web"],
    position: 0,
    created_at: "2026-12-01T12:00:00Z",
    updated_at: "2026-12-01T12:00:00Z",
    closed_at: null,
    value_amount: null,
    value_currency_code: null,
    expected_close_date: null,
    action_due: null,
    action_owner: null,
    message_count: 0,
    next_appointment: null,
    ...overrides,
    contact: {
      id: "contact-1",
      name: "Ana Cruz",
      phone: "+639171234567",
      email: "ana@example.com",
      source: "form",
      last_activity_at: "2026-12-14T12:00:00Z",
      replied: false,
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
      company: { id: "company-1", name: "Northline" },
      ...overrides.contact,
    },
  };
}

const emptyFilters = { q: "", source: "", tag: "", stage: "", activity: "", owner: "" };

test("pipeline filters use the loaded tenant rows and keep each filter rule", () => {
  const row = card();
  assert.equal(matchesOpportunity(row, emptyFilters, NOW), true);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, q: "  northline " }, NOW), true);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, q: "missing" }, NOW), false);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, source: "form" }, NOW), true);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, source: "manual" }, NOW), false);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, tag: "VIP" }, NOW), true);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, tag: "other" }, NOW), false);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, stage: "stage-open" }, NOW), true);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, stage: "stage-other" }, NOW), false);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, activity: "recent" }, NOW), true);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, activity: "needs" }, NOW), false);

  const quiet = card({ contact: { last_activity_at: "2026-12-01T12:00:00Z" } });
  assert.equal(matchesOpportunity(quiet, { ...emptyFilters, activity: "needs" }, NOW), true);
  assert.equal(matchesOpportunity(quiet, { ...emptyFilters, activity: "recent" }, NOW), false);

  const owned = card({ action_owner: "member-1" });
  assert.equal(matchesOpportunity(owned, { ...emptyFilters, owner: "member-1" }, NOW), true);
  assert.equal(matchesOpportunity(owned, { ...emptyFilters, owner: "member-2" }, NOW), false);
  assert.equal(matchesOpportunity(owned, { ...emptyFilters, owner: "none" }, NOW), false);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, owner: "none" }, NOW), true);
  assert.equal(matchesOpportunity(row, { ...emptyFilters, owner: "member-1" }, NOW), false);
});

test("open pipeline cards exclude won and lost stages and tags stay unique and sorted", () => {
  const stages = [
    { id: "open", is_won: false, is_lost: false },
    { id: "won", is_won: true, is_lost: false },
    { id: "lost", is_won: false, is_lost: true },
  ];
  const cards = [
    card({ id: "a", stage_id: "open", tags: ["web", "vip"] }),
    card({ id: "b", stage_id: "won", tags: ["won"] }),
    card({ id: "c", stage_id: "lost", tags: ["lost", "vip"] }),
    card({ id: "d", stage_id: "open", tags: ["web", "alpha"] }),
  ];
  assert.deepEqual(
    openPipelineCards(cards, stages).map((row) => row.id),
    ["a", "d"],
  );
  assert.deepEqual(pipelineTags(cards), ["alpha", "lost", "vip", "web", "won"]);
});

test("won totals count every deal and add only the business currency", () => {
  const rows = [
    { value_amount: 5000, value_currency_code: "USD" },
    { value_amount: 900, value_currency_code: "EUR" },
    { value_amount: null, value_currency_code: "USD" },
    { value_amount: "250.5", value_currency_code: "USD" },
  ];
  assert.deepEqual(wonSummary(rows, "USD"), { count: 4, amount: 5250.5 });
  assert.deepEqual(wonSummary(rows, null), { count: 4, amount: 0 });
});
