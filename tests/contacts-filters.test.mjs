import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  CONTACTS_LIST_EMPTY,
  CONTACTS_STRIP,
  CONTACT_STRIP_FILTERS,
  contactMonthStart,
  contactOwedCountWords,
  contactOwedOtherCurrencyWords,
  contactQuietCutoff,
} from "@/lib/contacts-list";

describe("the contacts list filters", () => {
  test("keeps the four filters in the other lists' words", () => {
    const labels = CONTACTS_STRIP.map((entry) => entry.label);
    expect(labels).toContain("All contacts");
    expect(labels).toContain("Owes you money");
    expect(labels).toContain("No contact in 30 days");
    expect(labels).toContain("Added this month");
    expect([...CONTACT_STRIP_FILTERS]).toEqual(["contacts", "owed", "quiet", "new", "no-tags"]);
    for (const key of ["contacts", "owed", "quiet", "new"]) {
      expect(CONTACTS_LIST_EMPTY[key].length).toBeGreaterThan(0);
    }
  });

  test("starts the month on the first day, in the business day", () => {
    const start = contactMonthStart("2026-12-26", "UTC");
    expect(start.slice(0, 10)).toBe("2026-12-01");
    expect(contactQuietCutoff("2026-12-26")).toBe("2026-11-26");
  });

  test("counts the owes line and names another currency", () => {
    expect(contactOwedCountWords({ contacts: 7, companies: 4, moneyWords: "$3,100" })).toBe(
      "7 contacts owe you money, $3,100 in total across 4 companies.",
    );
    expect(contactOwedCountWords({ contacts: 1, companies: 1, moneyWords: "$40" })).toBe(
      "1 contact owes you money, $40 in total across 1 company.",
    );
    expect(contactOwedCountWords({ contacts: 0, companies: 0, moneyWords: "$0" })).toBe(
      "No contact owes you money.",
    );
    expect(contactOwedOtherCurrencyWords([])).toBeNull();
    expect(contactOwedOtherCurrencyWords(["EUR"])).toBe("Invoices in EUR are not counted.");
  });

  test("the reader keeps one read per fact and leaves no-tags alone", () => {
    const reader = readFileSync("lib/db/contacts.ts", "utf8");
    expect(reader).toContain('filters.filter === "quiet"');
    expect(reader).toContain("contactQuietCutoff");
    expect(reader).toContain("contactMonthStart");
    expect(reader).toContain("createdFrom: monthStart");
    expect(reader).toContain('filters.filter === "no-tags"');
    expect(reader).toContain('filters.filter === "owed"');
    expect(reader.match(/\.from\("contacts"\)/g)?.length).toBeGreaterThanOrEqual(1);

    const browser = readFileSync("components/client/ContactsBrowser.tsx", "utf8");
    expect(browser).toContain("contactOwedCountWords");
    expect(browser).toContain("contactOwedOtherCurrencyWords");
    expect(browser).toContain("firstRun");
    expect(browser).toContain("owedCompanyCount");

    const page = readFileSync("app/(client)/contacts/page.tsx", "utf8");
    expect(page).toContain('filter === "owed"');
    expect(page).toContain("owedCompanyCount");
    expect(page.match(/query<Array<\{ company_id/g)?.length).toBe(1);
  });
});
