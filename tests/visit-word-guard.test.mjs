import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * The client screens must never write the word for the work themselves.
 * The one place for the five words is lib/visit-words.ts; a string literal or
 * JSX text that says "visit" or "Served by" on one of these screens fails.
 */

const SCREENS = [
  "app/(client)/calendar/page.tsx",
  "app/(client)/visits/page.tsx",
  "app/(client)/contacts/[id]/page.tsx",
  "components/client/VisitDialog.tsx",
  "components/client/calendar/CalendarContent.tsx",
  "components/client/AppointmentRow.tsx",
  "components/client/AppointmentDayPanel.tsx",
  "components/client/ContactVisits.tsx",
  "components/client/ContactTabs.tsx",
  "components/client/visits/VisitsContent.tsx",
  "components/client/visits/VisitsEmpty.tsx",
  "components/client/visits/VisitsFilters.tsx",
  "components/client/TenantSettingsForm.tsx",
];

export function hardCodedWorkWordSnippets(source) {
  let text = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  // Import paths contain "visit" in the file name; they render no copy.
  text = text.replace(/^\s*import[\s\S]*?from\s+["'][^"']+["'];?/gm, "");
  text = text.replace(/^\s*import\s+["'][^"']+["'];?/gm, "");
  // The CSV export kind is a code identifier, not copy a person reads.
  text = text.replace(/kind\s*=\s*["']visits["']/g, "");

  const found = [];
  const literal = /(["'`])((?:\\.|(?!\1)[^\\])*?)\1/g;
  for (const match of text.matchAll(literal)) {
    let value = match[2] ?? "";
    // Template expressions are code; only the static text renders copy.
    if (match[1] === "`") {
      let previous;
      do {
        previous = value;
        value = value.replace(/\$\{[^{}]*\}/g, "");
      } while (value !== previous);
    }
    // Route paths such as /visits keep their address and render no copy.
    if (/^\/[a-z0-9/_?&=${}.-]*$/i.test(value)) continue;
    if (/\bvisits?\b/i.test(value) || /\bserved by\b/i.test(value)) found.push(value);
  }
  // JSX text with no braces, tags or code operators inside.
  for (const match of text.matchAll(/>([^<>{}]+)</g)) {
    const value = match[1] ?? "";
    if (/[=()&|;]/.test(value)) continue;
    if (/\bvisits?\b/i.test(value) || /\bserved by\b/i.test(value)) found.push(value.trim());
  }
  return found;
}

test("no client screen hard-codes the work word or Served by", () => {
  for (const file of SCREENS) {
    const source = readFileSync(file, "utf8");
    assert.deepEqual(hardCodedWorkWordSnippets(source), [], `${file} must read the word from lib/visit-words.ts`);
  }
});
