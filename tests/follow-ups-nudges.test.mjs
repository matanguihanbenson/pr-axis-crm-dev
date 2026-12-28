import { existsSync, readFileSync } from "node:fs";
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
    expect(reader.match(/\.eq\("tenant_id", tenantId\)/g)?.length).toBe(5);
    expect(reader).toContain("limit(SCAN_ROWS)");
    expect(reader).toContain("contact:contacts(name, email)");
    expect(reader).toContain("last_chased_at");

    const page = readFileSync("app/(client)/follow-ups/page.tsx", "utf8");
    expect(page).toContain("listFollowUps(supabase, tenantId");
    expect(page).toContain("InvoiceReminderSendButton");
    expect(page).toContain("TaskActions");
    expect(page).toContain("See all");
    expect(page).toContain("FOLLOW_UPS_EMPTY.page");
    expect(page).not.toContain("from(\"customer_invoices\")");
  });

  test("the reminder button follows the tenant setting and a snooze hides the row", () => {
    const page = readFileSync("app/(client)/follow-ups/page.tsx", "utf8");
    expect(page).toContain("getCustomerInvoiceReminderMode(supabase, tenantId)");
    expect(page).toContain("canRemind={canRemind}");
    expect(page).toContain("canRemind = canWrite && reminderMode.ok");
    expect(page).toContain("canRemind={canRemind}");
    expect(page.match(/SnoozeRow/g)?.length).toBeGreaterThanOrEqual(4);

    const action = readFileSync("app/(client)/follow-ups/actions.ts", "utf8");
    expect(action).toContain('"use server"');
    expect(action).toContain("follow_up_snoozes");
    expect(action).toContain("addFollowUpDays(today, SNOOZE_DAYS)");
    expect(action).toContain('revalidatePath("/follow-ups")');
    expect(action).toContain("getClientSession");

    const row = readFileSync("components/client/follow-ups/SnoozeRow.tsx", "utf8");
    expect(row).toContain("Saving the snooze for");
    expect(row).toContain("type: \"loading\"");
    expect(row).toContain("setHidden(true)");
    expect(row).toContain("toast.error(\"Not saved\"");

    const reader = readFileSync("lib/db/follow-up-nudges.ts", "utf8");
    expect(reader).toContain('from("follow_up_snoozes")');
    expect(reader).toContain("snoozed_until");
    expect(reader).toContain("snoozed.has(`invoice:${row.id}`)");
    expect(reader).toContain("snoozed.has(`quote:${row.id}`)");
    expect(reader).toContain("snoozed.has(`deal:${row.id}`)");
    expect(reader).toContain("snoozed.has(`task:${row.id}`)");

    const migration = readFileSync(
      "supabase/migrations/20261226150000_follow_up_snoozes.sql",
      "utf8",
    );
    expect(migration).toContain("enable row level security");
    expect(migration).toContain("public.app_current_tenant_id()");
    expect(migration).toContain("user_id = auth.uid()");

    expect(existsSync("components/client/follow-ups/FollowUpsList.tsx")).toBe(false);
    expect(existsSync("components/client/follow-ups/FollowUpSearch.tsx")).toBe(false);
    expect(existsSync("lib/db/follow-ups.ts")).toBe(false);
  });

  test("a Later record ends when the nudge stops being true", () => {
    const reader = readFileSync("lib/db/follow-up-nudges.ts", "utf8");
    const at = (text) => {
      const index = reader.indexOf(text);
      expect(index).toBeGreaterThan(-1);
      return index;
    };
    // The truth check comes first, so a priced or answered row drops out even
    // while a snooze record exists.
    expect(at("snoozed.has(`invoice:${row.id}`)")).toBeGreaterThan(
      at("if (daysLate === null) continue;"),
    );
    expect(at("snoozed.has(`quote:${row.id}`)")).toBeGreaterThan(
      at("if (view.expired) continue;"),
    );
    expect(at("snoozed.has(`deal:${row.id}`)")).toBeGreaterThan(
      at("if (quietDays < FOLLOW_UPS_QUIET_DAYS) continue;"),
    );
    expect(at("row.status === \"open\"")).toBeGreaterThan(-1);
  });
});
