import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  averageLateDays,
  bandLabel,
  daysLateFor,
  daysLateWords,
  owedBand,
  OWED_BANDS,
} from "../lib/report-owed.ts";

const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
const reader = readFileSync("lib/db/reports-owed.ts", "utf8");
const sql = readFileSync("supabase/migrations/20261222110000_reports_owed.sql", "utf8");

const TODAY = "2026-12-22";

test("the band edges are due today, 1, 30, 31, 60 and 61 days late", () => {
  const edges = [
    ["2026-12-22", 0, "not_due", "Not yet due"],
    ["2026-12-21", 1, "late_1_30", "1 to 30 days late"],
    ["2026-11-22", 30, "late_1_30", "1 to 30 days late"],
    ["2026-11-21", 31, "late_31_60", "31 to 60 days late"],
    ["2026-10-23", 60, "late_31_60", "31 to 60 days late"],
    ["2026-10-22", 61, "late_over_60", "More than 60 days late"],
    ["2027-01-05", -14, "not_due", "Not yet due"],
  ];
  for (const [anchor, days, key, label] of edges) {
    assert.equal(daysLateFor(anchor, TODAY), days, `days late for ${anchor}`);
    assert.equal(owedBand(days), key, `band for ${days} days`);
    assert.equal(bandLabel(key), label);
    assert.equal(owedBand(daysLateFor(anchor, TODAY)), key);
  }
  assert.equal(OWED_BANDS.length, 4);
});

test("an invoice with no due date uses its issue date", () => {
  assert.ok(sql.includes("coalesce(i.due_date, i.issue_date) as anchor"));
  assert.equal(daysLateFor("2026-11-01", TODAY), 51);
  assert.equal(owedBand(51), "late_31_60");
  // The query keeps a null due date null, so the row shows "No due date".
  assert.ok(sql.includes("'dueDate', due_date"));
});

test("a part payment lowers the amount still owed, and a paid invoice is out", () => {
  // The reused rule: state sent only, owed = total - payments, floored at zero.
  assert.ok(sql.includes("and i.state = 'sent'"));
  assert.ok(sql.includes("greatest("));
  assert.ok(sql.includes("i.total_cents - coalesce("));
  assert.ok(sql.includes("where owed.owed_cents > 0"));
  assert.equal(sql.includes("'paid'"), false);
  assert.equal(sql.includes("'void'"), false);
});

test("the average counts the late ones only", () => {
  assert.equal(averageLateDays(0, 0), null);
  assert.equal(averageLateDays(90, 3), 30);
  assert.equal(averageLateDays(1, 1), 1);
});

test("the page shows the tab, three numbers, four bands and Show more", () => {
  assert.ok(page.includes("REPORT_OWED.tab"));
  assert.ok(page.includes("REPORT_OWED.total"));
  assert.ok(page.includes("REPORT_OWED.late"));
  assert.ok(page.includes("REPORT_OWED.averageLate"));
  assert.ok(page.includes("data.bands.map"));
  assert.ok(page.includes("REPORT_OWED.showMore"));
  assert.ok(page.includes("view=owed&show="));
  // The tab is gated on the invoices feature.
  assert.ok(page.includes('featureKey("core_crm", "quotes")'));
  assert.ok(page.includes('params.view === "owed" && invoicesOn'));
  // A row links to the invoice.
  assert.ok(page.includes("href={row.href}"));
  assert.ok(reader.includes("`/invoices/${row.id}`"));
  assert.equal(daysLateWords(0), "Not yet due");
  assert.equal(daysLateWords(1), "1 day late");
});

test("the age table names the oldest invoice and keeps None. on an empty row", async () => {
  const { REPORT_OWED } = await import("../lib/report-owed.ts");
  assert.equal(
    REPORT_OWED.oldest("Ana Studio", "₱12,000.00", 74),
    "Oldest: Ana Studio, ₱12,000.00, 74 days late.",
  );
  assert.equal(REPORT_OWED.oldest("Ana Studio", "₱12,000.00", 1).includes("1 day late"), true);
  assert.equal(REPORT_OWED.ageNone, "None.");
  assert.equal(REPORT_OWED.ageSum, "These four rows add up to the total above.");
  assert.equal(REPORT_OWED.ageTitle, "How old the money you are owed is");
  assert.ok(page.includes("REPORT_OWED.ageTitle"));
  assert.ok(page.includes("data.bands.map"), "the four bands still come from the one read");
});
