import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { chaseCountHeading, REPORT_CHASE, REPORT_CHASE_ROWS } from "@/lib/report-chase";
import { otherCurrencyLine, quoteWaitWords } from "@/lib/follow-up-nudges";

describe("the Reports What to chase card", () => {
  test("keeps the card title, the two parts and the empty line", () => {
    expect(REPORT_CHASE.title).toBe("What to chase");
    expect(REPORT_CHASE.lateInvoices).toBe("Late invoices");
    expect(REPORT_CHASE.quietQuotes).toBe("Quiet quotes");
    expect(REPORT_CHASE.empty).toBe("Nothing to chase today.");
    expect(REPORT_CHASE_ROWS).toBe(3);
    expect(chaseCountHeading(REPORT_CHASE.lateInvoices, 4)).toBe("Late invoices (4)");
    expect(chaseCountHeading(REPORT_CHASE.quietQuotes, 0)).toBe("Quiet quotes (0)");
  });

  test("names the currency left out and the wait on a quote", () => {
    expect(otherCurrencyLine([])).toBeNull();
    expect(otherCurrencyLine(["EUR"])).toBe("Invoices in EUR are not counted.");
    expect(quoteWaitWords("2026-12-19T04:00:00.000Z", "2026-12-28")).toBe("Waiting 9 days");
    expect(quoteWaitWords("2026-12-27T04:00:00.000Z", "2026-12-28")).toBe("Waiting 1 day");
    expect(quoteWaitWords("2026-12-28T04:00:00.000Z", "2026-12-28")).toBe("Sent today");
    expect(quoteWaitWords(null, "2026-12-28")).toBe("Sent today");
  });

  test("reads once per part, three rows, business currency only", () => {
    const reader = readFileSync("lib/db/reports-chase.ts", "utf8");
    expect(reader.match(/\.eq\("tenant_id", tenantId\)/g)?.length).toBe(2);
    expect(reader).toContain('from("customer_invoices")');
    expect(reader).toContain('from("quotes")');
    expect(reader).toContain("invoiceOverdueDaysFor");
    expect(reader).toContain("quoteView");
    expect(reader).toContain("slice(0, REPORT_CHASE_ROWS)");
    expect(reader).toContain("otherCurrencies");
    expect(reader).not.toContain("follow_up_snoozes");
    expect(reader).not.toContain("for (const row of chaseInvoices)");
  });

  test("the card sits in the overview with the two row actions and one gate", () => {
    const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
    expect(page).toContain("function ChaseCard(");
    expect(page).toContain("getReportChase(supabase, tenant.id");
    expect(page).toContain("getCustomerInvoiceReminderMode(supabase, tenant.id)");
    expect(page).toContain("canRemind");
    expect(page).toContain("<InvoiceReminderSendButton");
    expect(page).toContain("<QuoteFollowUpButton");
    expect(page).toContain('variant="row"');
    expect(page).toContain("REPORT_CHASE.empty");
    expect(page).toContain("otherCurrencyLine(data.otherCurrencies)");
    expect(page).toContain("min-h-11");
  });
});
