import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const {
  RECORD_SEARCH_EMPTY,
  RECORD_SEARCH_GROUP_LIMIT,
  RECORD_SEARCH_PLACEHOLDER,
  RECORD_SEARCH_PROMPT,
  recordGroupTitle,
} = await import("@/lib/record-search");
const { searchPaletteKey } = await import("@/lib/search-commands");

/**
 * One search for the whole business: six kinds, five rows each, a heading with
 * the count, two plain empty lines, arrow keys and no record the plan hides.
 */

const reader = readFileSync("lib/db/record-search.ts", "utf8");
const overlay = readFileSync("components/client/GlobalSearch.tsx", "utf8");
const action = readFileSync("app/(client)/search-actions.ts", "utf8");
const header = readFileSync("components/shared/HeaderUtilities.tsx", "utf8");

test("results are grouped by kind with the number found", () => {
  assert.equal(recordGroupTitle("People", 3), "People, 3");
  assert.match(overlay, /recordGroupTitle\(section\.label, section\.total\)/);
  assert.match(overlay, /section\.key\.startsWith\("records:"\)/);

  for (const [key, label] of [
    ["contacts", "People"],
    ["companies", "Companies"],
    ["deals", "Deals"],
    ["quotes", "Quotes"],
    ["invoices", "Invoices"],
    ["projects", "Projects"],
  ]) {
    assert.match(reader, new RegExp(`key: "${key}",\\s*\\n\\s*label: "${label}"`));
  }
  assert.equal(reader.includes("key: \"services\""), false, "the old services group is gone");
});

test("each kind caps at five rows and opens its own page", () => {
  assert.equal(RECORD_SEARCH_GROUP_LIMIT, 5);
  const limits = reader.match(/\.limit\(limit\)/g) ?? [];
  assert.equal(limits.length, 6, "one capped read for each of the six kinds");
  for (const href of ["/contacts/", "/companies/", "/pipeline/", "/quotes/", "/invoices/", "/projects/"]) {
    assert.ok(reader.includes(`\`${href}`), `a result opens ${href}`);
  }
  assert.equal(reader.includes("/services?service="), false, "no services result is offered");
});

test("the two empty lines are exact", () => {
  assert.equal(RECORD_SEARCH_PROMPT, "Type a name or a number.");
  assert.equal(RECORD_SEARCH_EMPTY, "Nothing matches that word.");
  assert.match(overlay, /RECORD_SEARCH_PROMPT/);
  assert.match(overlay, /RECORD_SEARCH_EMPTY/);
  assert.match(section(overlay, "showPrompt"), /search\.length < RECORD_SEARCH_MIN/);
});

function section(source, name) {
  const at = source.indexOf(`const ${name} =`);
  assert.ok(at >= 0, `${name} is in the overlay`);
  return source.slice(at, at + 200);
}

test("the keyboard moves, opens and closes, and the field never traps focus", () => {
  assert.deepEqual(searchPaletteKey("ArrowDown", 0, 3), { type: "move", index: 1 });
  assert.deepEqual(searchPaletteKey("Enter", 1, 3), { type: "run", index: 1 });
  assert.deepEqual(searchPaletteKey("Escape", 1, 3), { type: "close" });
  assert.deepEqual(searchPaletteKey("Tab", 1, 3), { type: "ignore" });

  assert.match(overlay, /role="combobox"/);
  assert.match(overlay, /aria-activedescendant/);
  assert.match(overlay, /aria-autocomplete="list"/);
  assert.match(overlay, /searchPaletteKey\(event\.key, activeIndex, ordered\.length\)/);
  assert.equal(overlay.includes("inert"), false, "nothing inerts the rest of the app");
  assert.equal(overlay.includes("focusin"), false, "no focus trap is installed");
});

test("search stays inside the signed-in business and hides what the plan hides", () => {
  assert.match(action, /session\.data\.tenant\.id/);
  assert.match(action, /getEnabledFeatureKeys/);
  assert.equal(action.includes("tenantId: input"), false, "a caller cannot pass a business");
  assert.equal((reader.match(/\.eq\("tenant_id", tenantId\)/g) ?? []).length >= 6, true);
  for (const gated of ["hasContacts", "hasDeals", "hasQuotes", "hasProjects"]) {
    assert.ok(reader.includes(`if (!${gated}) return { data: { rows: [], total: 0 }, error: null }`));
  }
  assert.match(reader, /definition\.key === "invoices" \|\| definition\.key === "quotes"/);
});

test("the header holds a 44 px search that opens the field", () => {
  assert.match(header, /aria-label="Search this business"/);
  assert.match(header, /aria-keyshortcuts="Control\+K Meta\+K"/);
  assert.match(header, /search\.open/);
  assert.match(header, /size-7 touch-target/);
  assert.equal(header.includes("<input"), false, "the narrow header keeps a button, not a field");
  assert.match(overlay, /min-h-11/);
  assert.match(overlay, /placeholder=\{RECORD_SEARCH_PLACEHOLDER\}/);
  assert.equal(
    RECORD_SEARCH_PLACEHOLDER,
    "Search people, companies, deals, quotes, invoices and projects",
  );
});
