import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  buildInvoiceTimeLines,
  entryDescription,
  hoursQuantity,
  hoursText,
  INVOICE_TIME_COPY,
  invoiceTimeRefusal,
  lineAmountCents,
  linesTotalCents,
  minutesWords,
  timeRange,
} from "../lib/invoice-time.ts";

const migration = readFileSync("supabase/migrations/20261222120000_time_entries_invoice.sql", "utf8");
const action = readFileSync("app/(client)/invoices/time-actions.ts", "utf8");

const entry = (overrides) => ({
  id: "e1",
  minutes: 90,
  spentOn: "2026-12-15",
  note: null,
  projectId: "p1",
  projectName: "Website",
  taskTitle: null,
  ...overrides,
});

test("hours become money with half-up rounding at the line", () => {
  // 90 minutes at 10.00 an hour is 15.00.
  assert.equal(lineAmountCents(90, 1000), 1500);
  // 30 minutes at 0.01 is 0.005, and half up keeps one cent.
  assert.equal(lineAmountCents(30, 1), 1);
  // 10 minutes at 0.01 is 0.00166, and rounds to nothing.
  assert.equal(lineAmountCents(10, 1), 0);
  // 25 minutes at 20.00 is 8.333, and rounds to 8.33.
  assert.equal(lineAmountCents(25, 2000), 833);
  assert.equal(lineAmountCents(0, 2000), 0);
  assert.equal(lineAmountCents(60, 0), 0);
  assert.equal(hoursQuantity(90), 1.5);
  assert.equal(hoursText(80), "1.33");
  assert.equal(hoursText(45), "0.75");
  assert.equal(minutesWords(90), "1h 30m");
  assert.equal(minutesWords(45), "45m");
});

test("one line per project sums the minutes of each project", () => {
  const lines = buildInvoiceTimeLines(
    [
      entry({ id: "a", projectId: "p1", projectName: "Website", minutes: 90, note: "Home page" }),
      entry({ id: "b", projectId: "p1", projectName: "Website", minutes: 30 }),
      entry({ id: "c", projectId: "p2", projectName: "Brand", minutes: 60 }),
    ],
    { mode: "project", rateCents: 1000 },
  );
  assert.equal(lines.length, 2);
  const website = lines.find((line) => line.description.startsWith("Website"));
  assert.equal(website.quantity, 2);
  assert.equal(website.amountCents, 2000);
  assert.match(website.description, /Website: 2\.00 hours/);
  assert.match(website.description, /Home page/);
  const brand = lines.find((line) => line.description.startsWith("Brand"));
  assert.equal(brand.quantity, 1);
  assert.equal(brand.amountCents, 1000);
  assert.equal(linesTotalCents(lines), 3000);
});

test("one line per entry writes a line each, with the task and the note", () => {
  const lines = buildInvoiceTimeLines(
    [
      entry({ id: "a", minutes: 30, taskTitle: "Header", note: "Picked colours" }),
      entry({ id: "b", minutes: 15 }),
    ],
    { mode: "entry", rateCents: 1200 },
  );
  assert.equal(lines.length, 2);
  assert.equal(lines[0].description, "Website: Header: 30m: Picked colours");
  assert.equal(lines[0].quantity, 0.5);
  assert.equal(lines[0].amountCents, 600);
  assert.equal(lines[1].description, entryDescription(entry({ id: "b", minutes: 15 })));
  assert.equal(lines[1].quantity, 0.25);
  assert.equal(lines[1].amountCents, 300);
});

test("a used entry, a zero rate and a foreign invoice are refused", () => {
  assert.equal(
    invoiceTimeRefusal({ state: "sent", isOwner: true, entryCount: 1, rateCents: 1000 }),
    INVOICE_TIME_COPY.refusals.notDraft,
  );
  assert.equal(
    invoiceTimeRefusal({ state: "draft", isOwner: false, entryCount: 1, rateCents: 1000 }),
    INVOICE_TIME_COPY.refusals.role,
  );
  assert.equal(
    invoiceTimeRefusal({ state: "draft", isOwner: true, entryCount: 0, rateCents: 1000 }),
    INVOICE_TIME_COPY.refusals.noEntries,
  );
  assert.equal(
    invoiceTimeRefusal({ state: "draft", isOwner: true, entryCount: 1, rateCents: 0 }),
    INVOICE_TIME_COPY.refusals.zeroRate,
  );
  assert.equal(
    invoiceTimeRefusal({ state: "draft", isOwner: true, entryCount: 1, rateCents: 1000, usedCount: 1 }),
    INVOICE_TIME_COPY.refusals.used,
  );
  assert.equal(
    invoiceTimeRefusal({ state: "draft", isOwner: true, entryCount: 1, rateCents: 1000 }),
    null,
  );
  // The action refuses a row that already sits on another invoice.
  assert.ok(action.includes("entry.invoice_id"));
  assert.ok(action.includes("INVOICE_TIME_COPY.refusals.used"));
  // The database refuses it again, because a raw caller can skip the action.
  assert.ok(migration.includes("e.invoice_id is null"));
  assert.ok(migration.includes("One of those entries is already on another invoice"));
  assert.ok(migration.includes("Only a draft invoice can take tracked time."));
  assert.ok(migration.includes("invoice_id uuid references public.customer_invoices"));
  assert.ok(migration.includes("time_entries_tenant_invoice_idx"));
});

test("the ranges follow the business day", () => {
  // 14 December 2026 is a Monday.
  assert.deepEqual(timeRange("this_week", "2026-12-14"), { from: "2026-12-14", to: "2026-12-14" });
  assert.deepEqual(timeRange("this_week", "2026-12-17"), { from: "2026-12-14", to: "2026-12-17" });
  assert.deepEqual(timeRange("last_week", "2026-12-17"), { from: "2026-12-07", to: "2026-12-13" });
  assert.deepEqual(timeRange("this_month", "2026-12-17"), { from: "2026-12-01", to: "2026-12-17" });
  assert.deepEqual(timeRange("custom", "2026-12-17", { from: "2026-12-20", to: "2026-12-05" }), {
    from: "2026-12-05",
    to: "2026-12-20",
  });
});
