import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  PROJECT_SORTS,
  PROJECT_SORT_LABEL,
  PROJECT_VIEWS,
  PROJECT_VIEW_EMPTY,
  PROJECT_VIEW_LABEL,
  projectActivityWords,
  projectViewHref,
  projectOtherCurrencyWords,
  projectOwedCountWords,
  projectOwedWords,
  projectSort,
  projectView,
} from "@/lib/project-facts";

describe("the projects list facts and filters", () => {
  test("names the money owed on a project row", () => {
    expect(
      projectOwedWords({ count: 3, cents: 120000, oldestDays: 9, currency: "USD" }),
    ).toBe("3 invoices past their due day, $1,200 owed, oldest 9 days late");
    expect(projectOwedWords({ count: 1, cents: 4000, oldestDays: 1, currency: "USD" })).toContain(
      "1 invoice past its due day",
    );
    expect(projectOwedWords({ count: 0, cents: 0, oldestDays: 0, currency: "USD" })).toBe(
      "Nothing is owed on this project",
    );
  });

  test("uses the shared last spoke words", () => {
    const now = new Date("2026-12-26T09:00:00Z");
    expect(projectActivityWords(null, now)).toBe("No contact yet");
    expect(projectActivityWords("2026-12-20T09:00:00Z", now)).toBe("Last spoke 6 days ago");
    expect(projectActivityWords("2026-12-26T01:00:00Z", now)).toBe("Last spoke today");
  });

  test("keeps four filters and three orders, and reads them from the address", () => {
    expect([...PROJECT_VIEWS]).toEqual(["all", "in_progress", "done", "owes"]);
    expect(PROJECT_VIEW_LABEL.owes).toBe("Owes you money");
    expect([...PROJECT_SORTS]).toEqual(["newest", "name", "start"]);
    expect(PROJECT_SORT_LABEL.start).toBe("Starting soonest");
    expect(projectView("in_progress", null)).toBe("in_progress");
    expect(projectView(null, "owes")).toBe("owes");
    expect(projectView(undefined, undefined)).toBe("all");
    expect(projectSort("start")).toBe("start");
    expect(projectSort("junk")).toBe("newest");
    expect(projectViewHref({ q: "roof", view: "owes", sort: "name" })).toBe(
      "/projects?q=roof&filter=owes&sort=name",
    );
    expect(projectViewHref({ view: "done" })).toBe("/projects?stage=done");
    expect(projectViewHref({ view: "all", sort: "newest" })).toBe("/projects");
    for (const key of PROJECT_VIEWS) {
      expect(PROJECT_VIEW_EMPTY[key].title.length).toBeGreaterThan(0);
      expect(PROJECT_VIEW_EMPTY[key].how.length).toBeGreaterThan(0);
    }
  });

  test("counts the owes line and names another currency", () => {
    expect(projectOwedCountWords(4, 240000, "$2,400")).toBe(
      "4 projects have money owed, $2,400 in total.",
    );
    expect(projectOwedCountWords(1, 4000, "$40")).toBe("1 project has money owed, $40 in total.");
    expect(projectOtherCurrencyWords([])).toBeNull();
    expect(projectOtherCurrencyWords(["EUR"])).toBe("Invoices in EUR are not counted.");
  });

  test("the page reads the owed facts and activity once and wires every control", () => {
    const page = readFileSync("app/(client)/projects/page.tsx", "utf8");
    expect(page).toContain("readProjectOwed(supabase, tenant.id, currency, null, today)");
    expect(page).toContain("readCompanyLastActivity(supabase, tenant.id)");
    expect(page.match(/readProjectOwed\(/g)?.length).toBe(1);
    expect(page).toContain("PROJECT_VIEWS.map");
    expect(page).toContain("PROJECT_SORTS.map");
    expect(page).toContain("projectOwedCountWords(");
    expect(page).toContain("projectOwedWords({");
    expect(page).toContain("PROJECT_VIEW_EMPTY[view]");
    expect(page).toContain("companyIds: view === \"owes\"");
    expect(page).not.toContain("from(\"customer_invoices\")");

    const reader = readFileSync("lib/db/project-facts.ts", "utf8");
    expect(reader).toContain('from("customer_invoices")');
    expect(reader).toContain("invoiceOverdueDaysFor");
    expect(reader).toContain(".limit(500)");
  });
});
