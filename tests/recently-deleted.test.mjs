import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  deleteConfirmBody,
  deleteConfirmTitle,
  deletedMessage,
  RECENTLY_DELETED_COPY,
  RECENTLY_DELETED_DAYS,
  recentlyDeletedList,
  recentlyDeletedWindow,
  restoredMessage,
  sinceDeleted,
} from "../lib/recently-deleted.ts";

const now = new Date("2026-12-28T10:00:00.000Z");
const window = recentlyDeletedWindow(now);
const row = (name, deletedAt, type = "contact") => ({
  type,
  id: name,
  name,
  deletedAt,
  deletedBy: null,
  deletedByName: null,
});

test("the window is the last 30 days and older records drop out", () => {
  assert.equal(RECENTLY_DELETED_DAYS, 30);
  assert.equal(sinceDeleted(now), "2026-11-28T10:00:00.000Z");
  const rows = recentlyDeletedList(
    [
      row("Old", "2026-11-27T10:00:00.000Z"),
      row("Edge", "2026-11-28T10:00:00.000Z"),
      row("New", "2026-12-28T09:00:00.000Z"),
      row("Future", "2026-12-29T10:00:00.000Z"),
    ],
    window,
  );
  assert.deepEqual(
    rows.map((entry) => entry.name),
    ["New", "Edge"],
  );
  assert.equal(RECENTLY_DELETED_COPY.kept, "Only the last 30 days are kept here.");
});

test("rows come newest first across the four kinds", () => {
  const rows = recentlyDeletedList(
    [
      row("Q-004", "2026-12-01T00:00:00.000Z", "quote"),
      row("Ana", "2026-12-20T00:00:00.000Z"),
      row("INV-002", "2026-12-10T00:00:00.000Z", "invoice"),
      row("Website", "2026-12-20T00:00:00.000Z", "project"),
    ],
    window,
  );
  assert.deepEqual(
    rows.map((entry) => [entry.name, entry.type]),
    [
      ["Ana", "contact"],
      ["Website", "project"],
      ["INV-002", "invoice"],
      ["Q-004", "quote"],
    ],
  );
});

test("a restore says what came back", () => {
  assert.equal(restoredMessage("Ana Cruz"), "Restored Ana Cruz.");
  assert.equal(
    restoredMessage("Ana Cruz", { invoice: 2 }),
    "Restored Ana Cruz and 2 invoices.",
  );
  assert.equal(
    restoredMessage("Ana Cruz", { invoice: 1, project: 1 }),
    "Restored Ana Cruz and 1 invoice, 1 project.",
  );
  assert.equal(restoredMessage("Q-004", { quote: 0 }), "Restored Q-004.");
});

test("the page reads the four kinds once each and never deletes", () => {
  const reader = readFileSync("lib/db/recently-deleted.ts", "utf8");
  const action = readFileSync(
    "app/(client)/settings/recently-deleted/actions.ts",
    "utf8",
  );
  const page = readFileSync(
    "app/(client)/settings/recently-deleted/page.tsx",
    "utf8",
  );
  const component = readFileSync(
    "components/client/settings/RecentlyDeletedList.tsx",
    "utf8",
  );
  const settings = readFileSync("app/(client)/settings/page.tsx", "utf8");

  // The list read, the delete path and the deleted-state read each name their table.
  for (const table of ["contacts", "projects", "customer_invoices", "quotes"]) {
    assert.ok(reader.split(`from("${table}")`).length - 1 >= 2, table);
  }
  assert.ok(reader.includes("Promise.all(["));
  assert.ok(reader.includes('not("deleted_at", "is", null)'));
  assert.ok(reader.includes("RECENTLY_DELETED_ROWS"));
  // Nothing on this page removes a row.
  assert.equal(reader.includes(".delete()"), false);
  assert.equal(component.includes(".delete()"), false);

  assert.ok(action.includes("can(session.data.role, \"contacts.write\")"));
  assert.ok(action.includes("restoreRecentlyDeletedAction"));
  assert.ok(action.includes("restoreDeletedRecord("));
  assert.ok(reader.includes("CRM_DELETED_RECORD_NOT_FOUND"));

  assert.ok(page.includes("listRecentlyDeleted(supabase, tenant.id)"));
  assert.ok(page.includes("can(role, \"contacts.write\")"));
  assert.ok(page.includes("backHref=\"/settings\""));

  assert.ok(component.includes("min-h-11"));
  assert.ok(component.includes("toast.success"));
  assert.ok(component.includes("router.refresh()"));

  assert.ok(settings.includes('href="/settings/recently-deleted"'));
});

test("a migration adds the missing soft delete columns, safe to run twice", () => {
  const migration = readFileSync(
    "supabase/migrations/20261228210000_recently_deleted.sql",
    "utf8",
  );
  for (const statement of [
    "alter table public.contacts add column if not exists deleted_by uuid;",
    "alter table public.projects add column if not exists deleted_at timestamptz;",
    "alter table public.projects add column if not exists deleted_by uuid;",
    "alter table public.customer_invoices add column if not exists deleted_at timestamptz;",
    "alter table public.customer_invoices add column if not exists deleted_by uuid;",
    "alter table public.quotes add column if not exists deleted_at timestamptz;",
    "alter table public.quotes add column if not exists deleted_by uuid;",
  ]) {
    assert.ok(migration.includes(statement), statement);
  }
  assert.ok(migration.includes("deleted_by = case when p_deleted then actor else null end"));
  assert.equal(migration.includes("drop table"), false);
  assert.equal(migration.includes("is null;"), false);
});

test("the delete confirm names the record, where it goes and the sent warning", () => {
  assert.equal(deleteConfirmTitle("INV-0007"), "Delete INV-0007?");
  assert.equal(
    deleteConfirmBody("invoice", false),
    "It goes to Recently deleted and comes back from there for 30 days.",
  );
  const sentInvoice = deleteConfirmBody("invoice", true);
  assert.ok(sentInvoice.includes("The client has this invoice."));
  assert.ok(sentInvoice.includes("Deleting it here does not unsend the invoice."));
  const sentQuote = deleteConfirmBody("quote", true);
  assert.ok(sentQuote.includes("The client has the quote link."));
  assert.ok(sentQuote.includes("Deleting it here does not unsend the quote."));
  assert.equal(deletedMessage("INV-0007"), "INV-0007 deleted. It is in Recently deleted.");
});

test("the delete path is shared and leaves the record's data alone", () => {
  const reader = readFileSync("lib/db/recently-deleted.ts", "utf8");
  const action = readFileSync(
    "app/(client)/settings/recently-deleted/actions.ts",
    "utf8",
  );
  const button = readFileSync("components/client/DeleteRecordButton.tsx", "utf8");
  const notice = readFileSync("components/client/DeletedRecordNotice.tsx", "utf8");

  assert.ok(reader.includes("export async function deleteRecord("));
  assert.ok(reader.includes("update({ deleted_at: new Date().toISOString(), deleted_by: deletedBy })"));
  assert.ok(reader.includes('.is("deleted_at", null)'));
  assert.equal(reader.includes(".delete()"), false);
  assert.equal(reader.includes('from("customer_invoice_payments").delete'), false);
  assert.equal(reader.includes('from("time_entries").delete'), false);
  assert.equal(reader.includes('from("messages").delete'), false);

  assert.ok(action.includes("export async function deleteRecordAction("));
  assert.ok(action.includes("can(session.data.role, \"contacts.write\")"));
  assert.ok(action.includes("deletedMessage(deleted.data.name)"));
  assert.ok(action.includes('revalidatePath("/settings/recently-deleted")'));

  assert.ok(button.includes("ConfirmDialog"));
  assert.ok(button.includes("deleteConfirmBody(type, wasSent)"));
  assert.ok(button.includes("toast.success"));
  assert.ok(button.includes("min-h-11"));

  assert.ok(notice.includes('href="/settings/recently-deleted"'));
});

test("the three pages offer Delete and say so when the record is deleted", () => {
  const project = readFileSync("app/(client)/projects/[id]/page.tsx", "utf8");
  const invoice = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
  const quote = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");

  assert.ok(project.includes('type="project"'));
  assert.ok(invoice.includes('type="invoice"'));
  assert.ok(quote.includes('type="quote"'));
  for (const page of [project, invoice, quote]) {
    assert.ok(page.includes("DeletedRecordNotice"));
    assert.ok(page.includes("readDeletedRecord("));
    assert.ok(page.includes("canWrite ?"));
  }
  assert.ok(invoice.includes("wasSent={Boolean(data.sentAt)}"));
  assert.ok(quote.includes("wasSent={Boolean(data.sentAt)}"));
});

test("deleted records leave the lists and stop opening as live rows", () => {
  const projects = readFileSync("lib/db/projects.ts", "utf8");
  const invoices = readFileSync("lib/db/customer-invoices.ts", "utf8");
  const quotes = readFileSync("lib/db/quotes.ts", "utf8");

  assert.equal(projects.split('.is("deleted_at", null)').length - 1, 11);
  assert.equal(invoices.split('.is("deleted_at", null)').length - 1, 11);
  assert.equal(quotes.split('.is("deleted_at", null)').length - 1, 12);
});

test("the contact timeline, company documents and the other lists skip deleted records", () => {
  const timeline = readFileSync("lib/db/contact-timeline.ts", "utf8");
  assert.equal(timeline.split('.is("deleted_at", null)').length - 1, 2);
  const quotesAt = timeline.indexOf('.from("quotes")');
  const invoicesAt = timeline.indexOf('.from("customer_invoices")');
  assert.ok(timeline.indexOf('.is("deleted_at", null)', quotesAt) < timeline.indexOf('.eq("contact_id"', quotesAt));
  assert.ok(timeline.indexOf('.is("deleted_at", null)', invoicesAt) < timeline.indexOf('.eq("contact_id"', invoicesAt));

  for (const [file, count] of [
    ["lib/db/company-documents.ts", 2],
    ["lib/db/contact-work.ts", 3],
    ["lib/db/contact-money.ts", 1],
    ["lib/db/company-overview.ts", 5],
    ["lib/db/calendar-markers.ts", 3],
    ["lib/db/follow-up-nudges.ts", 3],
    ["lib/db/open-chase.ts", 2],
    ["lib/db/project-documents.ts", 2],
    ["lib/db/client-page.ts", 3],
    ["lib/db/contact-statements.ts", 1],
    ["lib/db/company-filters.ts", 2],
    ["lib/db/quote-facts.ts", 1],
  ]) {
    const source = readFileSync(file, "utf8");
    assert.equal(source.split('.is("deleted_at", null)').length - 1, count, file);
  }
});

test("a deleted invoice or quote still opens a plain page that names nothing", () => {
  const invoiceLinks = readFileSync("lib/db/customer-invoice-links.ts", "utf8");
  const quoteLinks = readFileSync("lib/db/quote-links.ts", "utf8");
  assert.ok(invoiceLinks.includes('.is("deleted_at", null)'));
  assert.ok(quoteLinks.includes('.is("deleted_at", null)'));
  const invoicePage = readFileSync("app/i/[token]/page.tsx", "utf8");
  const quotePage = readFileSync("app/q/[token]/page.tsx", "utf8");
  assert.ok(invoicePage.includes("INVOICE_PUBLIC.unavailable"));
  assert.ok(quotePage.includes("QuoteUnavailable"));
  // The business PDF reads the same guarded invoice read, so a deleted one 404s.
  const pdf = readFileSync("lib/invoice-pdf.ts", "utf8");
  assert.ok(pdf.includes("getCustomerInvoice("));
});
