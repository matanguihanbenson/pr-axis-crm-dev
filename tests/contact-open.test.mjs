import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { CONTACT_OPEN } from "@/lib/contact-open";

describe("the contact page open block", () => {
  test("keeps the title, the two parts and the empty line", () => {
    expect(CONTACT_OPEN.title).toBe("Open from this person");
    expect(CONTACT_OPEN.invoices).toBe("Invoices");
    expect(CONTACT_OPEN.quotes).toBe("Quotes");
    expect(CONTACT_OPEN.empty).toBe("Nothing open from this person.");
    expect(CONTACT_OPEN.emptyInvoices.length).toBeGreaterThan(0);
    expect(CONTACT_OPEN.emptyQuotes.length).toBeGreaterThan(0);
  });

  test("the reader narrows to one person in the same two bounded reads", () => {
    const reader = readFileSync("lib/db/open-chase.ts", "utf8");
    expect(reader).toContain("export async function getOpenChase");
    expect(reader).toContain("contactId?: string | null");
    expect(reader.match(/\.eq\("contact_id", contactId\)/g)?.length).toBe(2);
    expect(reader.match(/\.eq\("tenant_id", tenantId\)/g)?.length).toBe(2);
    expect(reader).toContain('from("customer_invoices")');
    expect(reader).toContain('from("quotes")');
    expect(reader).toContain("limit(SCAN_ROWS)");
    expect(reader).toContain("invoiceOverdueDaysFor");
    expect(reader).toContain("quoteView");
    expect(reader).toContain("otherCurrencies");
    expect(reader).not.toContain("follow_up_snoozes");
  });

  test("the block shows three rows of each with the existing actions", () => {
    const card = readFileSync("components/client/contacts/ContactOpenCard.tsx", "utf8");
    expect(card).toContain("CONTACT_OPEN.empty");
    expect(card).toContain("otherCurrencyLine(data.otherCurrencies)");
    expect(card).toContain("<InvoiceReminderSendButton");
    expect(card).toContain("<QuoteFollowUpButton");
    expect(card).toContain('variant="row"');
    expect(card).toContain("min-h-11");
    expect(card).toContain('className="mt-4 min-w-0"');
    expect(card).not.toContain("shadow");
  });

  test("the contact page reads it once, gates it and names the person", () => {
    const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
    expect(page).toContain("getOpenChase(supabase, tenantId, {");
    expect(page).toContain("contactId: id,");
    expect(page).toContain("hasQuotes && showMoney");
    expect(page).toContain("getCustomerInvoiceReminderMode(supabase, tenantId)");
    expect(page).toContain("canRemind={canRemind}");
    expect(page).toContain("<ContactOpenCard");
    expect(page.indexOf("<ContactMoneyCard") < page.indexOf("<ContactOpenCard")).toBe(true);
    expect(page.indexOf("<ContactOpenCard") < page.indexOf("<ContactTimeCard")).toBe(true);
  });
});
