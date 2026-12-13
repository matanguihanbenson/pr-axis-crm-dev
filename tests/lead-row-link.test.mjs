import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * A lead row opens its lead. The whole row navigates, the row is the one focus
 * stop, and a press on a control inside the row keeps its own behaviour.
 */

const page = readFileSync("app/(client)/leads/page.tsx", "utf8");
const table = readFileSync("components/shared/DataTable.tsx", "utf8");
const navigator = readFileSync("components/shared/RowNavigator.tsx", "utf8");

test("the Leads table opens the lead from the whole row", () => {
  assert.match(page, /rowHref=\{\(row\) => `\/leads\/\$\{row\.id\}`\}/);
  assert.match(page, /<RowNavigator>/);
});

test("a row is one focus stop, so the name is not a second link", () => {
  assert.doesNotMatch(page, /href=\{`\/leads\/\$\{row\.id\}`\}/);
  assert.match(table, /tabIndex=\{href \? 0 : undefined\}/);
});

test("a press on a control inside the row does not open the lead", () => {
  assert.match(
    navigator,
    /const INTERACTIVE =\s*"a, button, input, select, textarea, label, \[role='menu'\], \[data-no-row-nav\]"/,
  );
  assert.match(navigator, /closest\(INTERACTIVE\)/);
});
