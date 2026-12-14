import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rowLinkTarget } from "@/lib/rows/row-link";

/**
 * A lead row opens its lead. The whole row navigates, the row is the one focus
 * stop, and a press on a control inside the row keeps its own behaviour.
 */

/** A DOM node stand-in: `closest` answers the two selectors the rule asks for. */
function node({ onControl = false, rowHref = null, insideRow = true }) {
  return {
    closest(selector) {
      if (selector.includes("[role='menu']")) return onControl ? {} : null;
      if (selector === "[data-row-href]") {
        if (!insideRow) return null;
        return { getAttribute: () => rowHref };
      }
      return null;
    },
  };
}

test("a press on a row opens the lead's page", () => {
  assert.equal(rowLinkTarget(node({ rowHref: "/leads/abc" })), "/leads/abc");
});

test("a press on a control inside the row opens nothing", () => {
  assert.equal(rowLinkTarget(node({ onControl: true, rowHref: "/leads/abc" })), null);
});

test("a press outside every row opens nothing", () => {
  assert.equal(rowLinkTarget(node({ insideRow: false, rowHref: null })), null);
  assert.equal(rowLinkTarget(node({ rowHref: null })), null);
  assert.equal(rowLinkTarget(null), null);
});

test("the Leads list links each person and the table keeps one focus stop", () => {
  const page = readFileSync("app/(client)/leads/page.tsx", "utf8");
  const list = readFileSync("components/client/leads/LeadsList.tsx", "utf8");
  const table = readFileSync("components/shared/DataTable.tsx", "utf8");

  // The grouped list replaced the table on this page, so each row's name is
  // the link to the person, built once in the reader.
  assert.match(page, /<LeadsList/);
  assert.match(list, /href=\{row\.href\}/);
  assert.match(table, /tabIndex=\{href \? 0 : undefined\}/, "the table row is the one stop");
});

test("the navigator reads its href and its guard from the one rule", () => {
  const navigator = readFileSync("components/shared/RowNavigator.tsx", "utf8");
  assert.match(navigator, /rowLinkTarget\(/);
  assert.doesNotMatch(navigator, /closest\(/, "the DOM walk lives in row-link, not here");
});
