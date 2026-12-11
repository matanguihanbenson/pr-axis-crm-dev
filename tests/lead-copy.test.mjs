import { test } from "bun:test";
import assert from "node:assert/strict";
import { importSummary } from "../lib/contact-import";
import { LEAD_EMPTY_COPY, leadEmptyKind, leadWonLine } from "../lib/leads";

/** The owner's words for the won line, the empty lead list, and the import result. */

test("the won line carries the year only outside this year", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  assert.equal(
    leadWonLine("2026-12-11T09:00:00Z", "UTC", now),
    "Won on Dec 11. Added to Contacts on Dec 11.",
  );
  assert.equal(
    leadWonLine("2025-12-11T09:00:00Z", "UTC", now),
    "Won on Dec 11, 2025. Added to Contacts on Dec 11, 2025.",
  );
  assert.equal(leadWonLine(null, "UTC", now), "Won. Added to Contacts.");
});

test("the empty lead list picks the owner's sentence", () => {
  assert.equal(
    LEAD_EMPTY_COPY.none.description,
    "No leads yet. When someone fills your form or calls, they appear here.",
  );
  assert.equal(
    LEAD_EMPTY_COPY.view.description,
    "No leads in this view. Choose All to see every lead.",
  );
  assert.equal(
    LEAD_EMPTY_COPY.search.description,
    "No lead matches that search. Try a name, a phone number, an email or a company.",
  );
  assert.equal(
    LEAD_EMPTY_COPY.later.description,
    "Nothing is set for later. A lead comes back here when you pick a date.",
  );
  assert.equal(
    LEAD_EMPTY_COPY.won.description,
    "No won leads yet. Move a lead to Won when they say yes.",
  );
  assert.equal(
    LEAD_EMPTY_COPY.lost.description,
    "No lost leads yet. When you mark a lead lost, we keep the reason here.",
  );

  assert.equal(leadEmptyKind({ tab: "open", searching: false, filtered: false, allCount: 0 }), "none");
  assert.equal(leadEmptyKind({ tab: "won", searching: false, filtered: false, allCount: 3 }), "won");
  assert.equal(leadEmptyKind({ tab: "lost", searching: false, filtered: false, allCount: 3 }), "lost");
  assert.equal(leadEmptyKind({ tab: "later", searching: false, filtered: false, allCount: 3 }), "later");
  assert.equal(leadEmptyKind({ tab: "open", searching: false, filtered: false, allCount: 3 }), "view");
  assert.equal(leadEmptyKind({ tab: "open", searching: true, filtered: true, allCount: 3 }), "search");
});

test("the import summary groups the reasons with counts", () => {
  assert.equal(
    importSummary(12, [
      { row: 2, name: "", reason: "Missing name" },
      { row: 3, name: "", reason: "Missing name" },
      { row: 4, name: "A", reason: "Phone already on another contact" },
    ]),
    "12 rows imported. 3 skipped: 2 had no name, 1 had a phone already on your list.",
  );
  assert.equal(importSummary(1, []), "1 row imported. Nothing skipped.");
  assert.equal(
    importSummary(0, [{ row: 2, name: "A", reason: "Already on your list" }]),
    "0 rows imported. 1 skipped: 1 were already on your list.",
  );
});
