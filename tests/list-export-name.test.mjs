import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { listExportFilename } from "@/lib/list-export-name";

describe("list export file names", () => {
  test("a filtered list names its view", () => {
    expect(listExportFilename("companies", "owes", "2026-12-26")).toBe("companies-owes-you-money.csv");
    expect(listExportFilename("companies", "quiet", "2026-12-26")).toBe("companies-quiet.csv");
    expect(listExportFilename("payments", "this-month", "2026-12-26")).toBe("payments-this-month.csv");
    expect(listExportFilename("payments", "last-month", "2026-12-26")).toBe("payments-last-month.csv");
    expect(listExportFilename("payments", "biggest-first", "2026-12-26")).toBe("payments-biggest-first.csv");
    expect(listExportFilename("quotes", "waiting", "2026-12-26")).toBe("quotes-waiting.csv");
    expect(listExportFilename("invoices", "late-1-7", "2026-12-26")).toBe("invoices-1-to-7-days-late.csv");
  });

  test("an unfiltered list keeps its date name", () => {
    expect(listExportFilename("companies", "all", "2026-12-26")).toBe("companies-2026-12-26.csv");
    expect(listExportFilename("quotes", null, "2026-12-26")).toBe("quotes-2026-12-26.csv");
    expect(listExportFilename("visits", undefined, "2026-12-26")).toBe("visits-2026-12-26.csv");
  });

  test("two views never share a name", () => {
    const names = new Set([
      listExportFilename("companies", "owes", "2026-12-26"),
      listExportFilename("companies", "quiet", "2026-12-26"),
      listExportFilename("companies", "new", "2026-12-26"),
      listExportFilename("companies", "all", "2026-12-26"),
      listExportFilename("payments", "this-month", "2026-12-26"),
      listExportFilename("payments", "last-month", "2026-12-26"),
      listExportFilename("payments", "by-client", "2026-12-26"),
    ]);
    expect(names.size).toBe(7);
  });

  test("every export builder uses the one name function", () => {
    const source = readFileSync("lib/db/list-export.ts", "utf8");
    expect(source).toContain('listExportFilename("companies"');
    expect(source).toContain('listExportFilename("payments"');
    expect(source).toContain('listExportFilename("quotes", status');
    expect(source).toContain('listExportFilename("invoices", lateFilter');
    expect(source).not.toContain("`quotes-${today}.csv`");
    expect(source).not.toContain("`companies-${today}.csv`");
  });
});
