import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const source = readFileSync("lib/db/list-export.ts", "utf8");
const companies = source.slice(source.indexOf("async function readCompaniesExport"), source.indexOf("function archivedCreatedAt"));
const payments = source.slice(source.indexOf("async function readPaymentsExport"), source.indexOf("async function readVisitsExport"));

describe("list exports follow the screen", () => {
  test("the companies export applies the owes, quiet and new views and the sort", () => {
    expect(companies).toContain('params.filter === "owes"');
    expect(companies).toContain("quietCutoff(viewToday)");
    expect(companies).toContain('addedSince: view === "new"');
    expect(companies).toContain('order: listOrder === "name" ? "name" : "newest"');
    expect(companies).toContain("readCompanyOwed(");
    expect(companies).toContain("readCompanyLastActivity(");
  });

  test("the payments export applies the month views, the 90 day view and the order", () => {
    expect(payments).toContain('paymentRangeBounds("month", today)');
    expect(payments).toContain('paymentRangeBounds("last-month", today)');
    expect(payments).toContain('view === "by-client" ? addDays(today, -90)');
    expect(payments).toContain('order === "biggest"');
  });

  test("the payments export carries a Currency column next to the amount", () => {
    expect(payments).toContain('"Amount",\n    "Currency",');
    expect(payments).toContain("payment.currency,");
  });

  test("one read per export", () => {
    expect(companies.match(/listCompaniesWithCounts\(/g)?.length).toBe(1);
    expect(payments.match(/listPaymentsForExport\(/g)?.length).toBe(1);
  });
});
