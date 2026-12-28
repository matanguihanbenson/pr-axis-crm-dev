import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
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

  for (const table of ["contacts", "projects", "customer_invoices", "quotes"]) {
    assert.equal(reader.split(`from("${table}")`).length - 1, 1, table);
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
