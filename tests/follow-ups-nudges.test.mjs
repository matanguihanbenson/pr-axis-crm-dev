import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  FOLLOW_UPS_EMPTY,
  FOLLOW_UPS_QUIET_DAYS,
  FOLLOW_UPS_TITLES,
  daysBetween,
  daysLateWords,
  followUpsSummary,
  otherCurrencyLine,
  quietDaysWords,
} from "@/lib/follow-up-nudges";

describe("the follow-ups page words", () => {
  test("sums the four groups into one plain line", () => {
    expect(
      followUpsSummary({ invoices: 3, owedWords: "$2,400", quotes: 2, deals: 1, tasks: 2 }),
    ).toBe("8 things need you today: $2,400 owed on 3 late invoices, 2 quotes waiting, 1 quiet deal, 2 tasks due.");
    expect(
      followUpsSummary({ invoices: 1, owedWords: "$40", quotes: 0, deals: 0, tasks: 0 }),
    ).toBe("1 thing needs you today: $40 owed on 1 late invoice.");
    expect(followUpsSummary({ invoices: 0, owedWords: "$0", quotes: 0, deals: 0, tasks: 0 })).toBe(
      FOLLOW_UPS_EMPTY.page,
    );
  });

  test("names the days late and the quiet days", () => {
    expect(daysLateWords(1)).toBe("1 day late");
    expect(daysLateWords(21)).toBe("21 days late");
    expect(quietDaysWords(14)).toBe("Quiet 14 days");
    expect(quietDaysWords(1)).toBe("Quiet 1 day");
    expect(FOLLOW_UPS_QUIET_DAYS).toBe(14);
    expect(daysBetween("2026-12-01", "2026-12-15")).toBe(14);
  });

  test("says plainly when another currency is left out", () => {
    expect(otherCurrencyLine([])).toBeNull();
    expect(otherCurrencyLine(["EUR"])).toBe("Invoices in EUR are not counted.");
    expect(otherCurrencyLine(["EUR", "GBP"])).toBe("Invoices in EUR and GBP are not counted.");
  });

  test("keeps one heading and one empty line for each group", () => {
    expect(FOLLOW_UPS_TITLES.invoices).toBe("Invoices past their due day");
    expect(FOLLOW_UPS_TITLES.quotes).toBe("Quotes waiting on a reply");
    expect(FOLLOW_UPS_TITLES.deals).toBe("Deals with no activity for 14 days");
    expect(FOLLOW_UPS_TITLES.tasks).toBe("Tasks due today or overdue");
    expect(FOLLOW_UPS_EMPTY.page).toBe("Nothing is overdue right now.");
    for (const key of ["invoices", "quotes", "deals", "tasks"]) {
      expect(FOLLOW_UPS_EMPTY[key].length).toBeGreaterThan(0);
    }
  });

  test("reads once per group, tenant scoped, and reuses the shared rules", () => {
    const reader = readFileSync("lib/db/follow-up-nudges.ts", "utf8");
    expect(reader).toContain('from("customer_invoices")');
    expect(reader).toContain('from("quotes")');
    expect(reader).toContain('from("opportunities")');
    expect(reader).toContain('from("tasks")');
    expect(reader).toContain("invoiceOverdueDaysFor");
    expect(reader).toContain("quoteView");
    expect(reader).toContain("last_activity_at");
    expect(reader.match(/\.eq\("tenant_id", tenantId\)/g)?.length).toBe(4);
    expect(reader).toContain("limit(SCAN_ROWS)");

    const page = readFileSync("app/(client)/follow-ups/page.tsx", "utf8");
    expect(page).toContain("listFollowUps(supabase, tenantId");
    expect(page).toContain("InvoiceReminderSendButton");
    expect(page).toContain("TaskList");
    expect(page).toContain("See all");
    expect(page).toContain("FOLLOW_UPS_EMPTY.page");
    expect(page).not.toContain("from(\"customer_invoices\")");
  });
});
