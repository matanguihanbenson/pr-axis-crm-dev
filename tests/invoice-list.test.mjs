import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  filterInvoiceRows,
  INVOICE_LIST_EMPTY,
  invoiceDueDateLabel,
  invoiceLateBand,
  invoiceLateCsvFileName,
  invoiceLateSummaryWords,
  invoiceListHref,
  invoiceMatchesSearch,
  parseInvoiceSearch,
} from "@/lib/invoice-list";
import { INVOICE_EMPTY } from "@/lib/invoice-words";

test("an age filter names its CSV file and counts its money in words", () => {
  assert.equal(invoiceLateCsvFileName("late-1-7"), "invoices-1-to-7-days-late.csv");
  assert.equal(invoiceLateCsvFileName("late-8-30"), "invoices-8-to-30-days-late.csv");
  assert.equal(invoiceLateCsvFileName("late-over-30"), "invoices-more-than-30-days-late.csv");
  assert.equal(invoiceLateBand("late-1-7"), "late_1_7");
  assert.equal(invoiceLateBand("late-8-30"), "late_8_30");
  assert.equal(invoiceLateBand("late-over-30"), "late_over_30");
  assert.equal(invoiceLateSummaryWords(3, 240000, "USD"), "3 invoices, $2,400 owed");
  assert.equal(invoiceLateSummaryWords(1, 5050, "USD"), "1 invoice, $50.50 owed");
  assert.equal(invoiceLateSummaryWords(2, 240000, "PHP"), "2 invoices, ₱2,400 owed");
});

const rows = [
  { id: "1", number: "INV-0001", customerName: "Quinn Buyer", companyName: "Buyer Co" },
  { id: "2", number: "INV-0002", customerName: "Ana Cruz", companyName: "Cruz Studio" },
  { id: "3", number: "INV-0003", customerName: null, companyName: "Harbor Works" },
];

test("invoice search matches invoice number, contact name and company name", () => {
  assert.equal(parseInvoiceSearch("  INV-0002  "), "INV-0002");
  assert.equal(parseInvoiceSearch(undefined), "");
  assert.equal(invoiceMatchesSearch(rows[0], "inv-0001"), true);
  assert.equal(invoiceMatchesSearch(rows[1], "ANA"), true);
  assert.equal(invoiceMatchesSearch(rows[2], "harbor"), true);
  assert.equal(invoiceMatchesSearch(rows[0], "missing"), false);
  assert.equal(invoiceMatchesSearch(rows[0], "   "), true);
  assert.deepEqual(
    filterInvoiceRows(rows, "0002").map((row) => row.id),
    ["2"],
  );
  assert.deepEqual(
    filterInvoiceRows(rows, "  ").map((row) => row.id),
    ["1", "2", "3"],
  );
});

test("invoice list links keep status, search, company, contact, report range and page", () => {
  assert.equal(invoiceListHref({}), "/invoices");
  assert.equal(invoiceListHref({ state: "all", query: "   " }), "/invoices");
  assert.equal(invoiceListHref({ contactId: "contact-1" }), "/invoices?contact=contact-1");
  assert.equal(
    invoiceListHref({ state: "sent", query: "INV-0002", companyId: "company-1" }),
    "/invoices?state=sent&q=INV-0002&company=company-1",
  );
  assert.equal(
    invoiceListHref({ state: "sent", query: "INV-0002", companyId: "company-1", contactId: "contact-1" }),
    "/invoices?state=sent&q=INV-0002&company=company-1&contact=contact-1",
  );
  assert.equal(
    invoiceListHref({ state: "paid", query: "quinn", page: 2 }),
    "/invoices?state=paid&q=quinn&page=2",
  );
  assert.equal(
    invoiceListHref({ state: "sent", range: "this-month", filter: "unpaid" }),
    "/invoices?state=sent&range=this-month&filter=unpaid",
  );
});

test("invoice due dates show in the business time zone and empty copy is plain", () => {
  assert.equal(invoiceDueDateLabel("2026-12-29", "Asia/Manila"), "Dec 29, 2026");
  assert.equal(invoiceDueDateLabel("2026-12-29", "America/New_York"), "Dec 29, 2026");
  assert.equal(invoiceDueDateLabel("2026-12-29", "UTC"), "Dec 29, 2026");
  assert.equal(INVOICE_LIST_EMPTY.search, "No invoices match that search.");
  assert.equal(INVOICE_LIST_EMPTY.contact, "No invoices for this contact.");
  assert.equal(INVOICE_EMPTY.filtered, "Choose another status or open all invoices.");
});

test("the Invoices list uses count, search, status filter, row facts and 44 px targets", () => {
  const page = readFileSync("app/(client)/invoices/page.tsx", "utf8");
  const search = readFileSync("components/client/invoices/InvoicesSearch.tsx", "utf8");
  const db = readFileSync("lib/db/customer-invoices.ts", "utf8");
  const guides = readFileSync("lib/guides-content.ts", "utf8");

  assert.match(page, /listCountLine\(/);
  assert.match(page, /one: "invoice"/);
  assert.match(page, /<InvoicesSearch/);
  assert.match(search, /label="Search invoices"/);
  assert.match(search, /placeholder="Invoice number or customer name"/);
  assert.match(search, /Clear search/);
  assert.match(search, /min-h-11/);
  assert.match(page, /ViewSwitcher label="Invoice status"/);
  assert.match(page, /INVOICE_LIST_EMPTY\.search/);
  assert.match(page, /invoiceDueDateLabel\(invoice\.dueDate, timeZone\)/);
  assert.match(page, /invoiceSummaryWords\(/);
  assert.match(page, /rowHref=\{\(invoice\) => `\/invoices\/\$\{invoice\.id\}`\}/);
  assert.match(page, /min-h-11/);
  assert.doesNotMatch(page, /sm:min-h-0/);
  assert.match(page, /contact\?: string/);
  assert.match(page, /const contactId = z\.uuid\(\)\.safeParse\(params\.contact\)/);
  assert.match(page, /ContactFilterChip/);
  assert.match(page, /readContactFilterName/);
  assert.match(page, /INVOICE_LIST_EMPTY\.contact/);
  assert.match(page, /contactId=\{contactId\}/);
  assert.match(search, /contactId\?: string/);
  assert.match(search, /invoiceListHref\(\{ query: nextQuery, state, companyId, contactId, range, filter \}\)/);
  assert.match(db, /\.eq\("contact_id", options\.contactId\)/);
  assert.match(db, /p_contact_id: options\.contactId \?\? null/);
  assert.match(page, /contact: contactId/);
  assert.match(page, /header: "Customer"/);
  assert.match(page, /header: "Total"/);
  assert.match(page, /header: "Still owed"/);
  assert.match(page, /header: "Status"/);
  assert.match(page, /No customer/);
  assert.match(db, /listCustomerInvoices\(/);

  assert.ok(
    guides.includes(
      "The count line shows how many services you have. After you search or pick an availability, it shows how many match. A line above the table names the best earning service and its share of billed money on Sent and Paid invoices in the last 12 months, or reads No billed money yet. when nothing has been billed. Each row shows the name, price, length, availability, how many times it appears on invoices in the last 12 months and the money billed for it, with plain zeros when it has never been used, and how many completed bookings the service had this month. Open the row to see the service. Use Edit to change it.",
    ),
  );
  for (const line of [
    "No services match that search.",
    "No services are offered yet.",
    "No services are marked no longer offered.",
    "No invoices match that search.",
  ]) {
    assert.ok(guides.includes(line), `missing line ${line}`);
  }
});
