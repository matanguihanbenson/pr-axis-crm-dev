import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  INVOICE_EDIT,
  invoiceDraftCheck,
  invoiceDraftTotalCents,
  invoiceEditRefusal,
  staleUpdatedAt,
} from "../lib/invoice-edit.ts";

const migration = readFileSync("supabase/migrations/20261222140000_invoice_draft_update.sql", "utf8");
const action = readFileSync("app/(client)/invoices/edit-actions.ts", "utf8");

test("the total is each line rounded half up, then summed", () => {
  assert.equal(
    invoiceDraftTotalCents([
      { description: "Work", quantity: 2, unitPriceCents: 2500 },
      { description: "Parts", quantity: 1, unitPriceCents: 1 },
    ]),
    5001,
  );
  // A fractional line still lands on a whole cent.
  assert.equal(
    invoiceDraftTotalCents([{ description: "Half", quantity: 0.5, unitPriceCents: 333 }]),
    167,
  );
  // A removed line is simply not in the list.
  const all = [
    { description: "Keep", quantity: 1, unitPriceCents: 1000 },
    { description: "Remove", quantity: 1, unitPriceCents: 999 },
  ];
  assert.equal(invoiceDraftTotalCents(all), 1999);
  assert.equal(invoiceDraftTotalCents([all[0]]), 1000);
  assert.equal(invoiceDraftTotalCents([]), 0);
});

test("an empty line list, a bad price and a bad quantity are refused", () => {
  const base = { note: null, issueDate: "2026-12-21", dueDate: "2027-01-20" };
  assert.equal(
    invoiceDraftCheck({ ...base, lines: [] }),
    INVOICE_EDIT.refusals.noLines,
  );
  assert.equal(
    invoiceDraftCheck({
      ...base,
      lines: [{ description: "Work", quantity: 1, unitPriceCents: 1000, priceOk: false }],
    }),
    INVOICE_EDIT.refusals.badPrice,
  );
  assert.equal(
    invoiceDraftCheck({
      ...base,
      lines: [{ description: "Work", quantity: 0, unitPriceCents: 1000 }],
    }),
    INVOICE_EDIT.refusals.badQuantity,
  );
  assert.equal(
    invoiceDraftCheck({
      ...base,
      lines: [{ description: "  ", quantity: 1, unitPriceCents: 1000 }],
    }),
    INVOICE_EDIT.refusals.noDescription,
  );
  assert.equal(
    invoiceDraftCheck({ ...base, issueDate: "21/12/2026", lines: [{ description: "Work", quantity: 1, unitPriceCents: 0 }] }),
    INVOICE_EDIT.refusals.badDates,
  );
  assert.equal(
    invoiceDraftCheck({
      ...base,
      note: "x".repeat(2001),
      lines: [{ description: "Work", quantity: 1, unitPriceCents: 1000 }],
    }),
    INVOICE_EDIT.refusals.longNote,
  );
  assert.equal(
    invoiceDraftCheck({ ...base, lines: [{ description: "Work", quantity: 1, unitPriceCents: 1000 }] }),
    null,
  );
});

test("a non-draft invoice and a member who is not the owner are refused", () => {
  assert.equal(
    invoiceEditRefusal({ state: "sent", isOwner: true }),
    INVOICE_EDIT.refusals.notDraft,
  );
  assert.equal(
    invoiceEditRefusal({ state: "paid", isOwner: true }),
    INVOICE_EDIT.refusals.notDraft,
  );
  assert.equal(
    invoiceEditRefusal({ state: "void", isOwner: true }),
    INVOICE_EDIT.refusals.notDraft,
  );
  assert.equal(
    invoiceEditRefusal({ state: "draft", isOwner: false }),
    INVOICE_EDIT.refusals.role,
  );
  assert.equal(invoiceEditRefusal({ state: "draft", isOwner: true }), null);
  // The server refuses it again, because a raw caller can skip the form.
  assert.ok(migration.includes("if v_invoice.state <> 'draft' then"));
  assert.ok(migration.includes("Only a draft invoice can change."));
  assert.ok(action.includes("state: draft.data.state"));
});

test("a stale page is refused and the loaded time is compared", () => {
  assert.equal(staleUpdatedAt("2026-12-21T09:00:00.000Z", "2026-12-21T09:00:00+00:00"), false);
  assert.equal(staleUpdatedAt("2026-12-21T09:00:00.000Z", "2026-12-21T10:00:00.000Z"), true);
  assert.equal(staleUpdatedAt(null, "2026-12-21T10:00:00.000Z"), false);
  assert.equal(INVOICE_EDIT.refusals.stale, "This invoice changed. Reload and try again.");
  assert.ok(migration.includes("v_invoice.updated_at is distinct from p_expected_updated_at"));
  assert.ok(migration.includes("This invoice changed. Reload and try again."));
});

test("the write recomputes the total and releases the marked hours", () => {
  assert.ok(migration.includes("select coalesce(sum(amount_cents), 0) into v_total"));
  assert.ok(migration.includes("set invoice_id = null"));
  assert.ok(migration.includes("where tenant_id = v_tenant and invoice_id = p_invoice"));
  // The total is never taken from the client.
  assert.equal(migration.includes("p_total"), false);
  assert.ok(action.includes("recordActivity"));
  assert.ok(action.includes('action: "invoice.updated"'));
});
