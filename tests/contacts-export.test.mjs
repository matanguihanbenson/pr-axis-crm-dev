import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { listExportFilename } from "@/lib/list-export-name";

describe("the contacts export", () => {
  test("names each contact view", () => {
    expect(listExportFilename("contacts", "owed", "2026-12-26")).toBe("contacts-owe-you-money.csv");
    expect(listExportFilename("contacts", "quiet", "2026-12-26")).toBe("contacts-quiet.csv");
    expect(listExportFilename("contacts", "new", "2026-12-26")).toBe("contacts-added-this-month.csv");
    expect(listExportFilename("contacts", "no-tags", "2026-12-26")).toBe("contacts-no-tags.csv");
    expect(listExportFilename("contacts", "contacts", "2026-12-26")).toBe("contacts-2026-12-26.csv");
  });

  test("the reader follows the filter, the search word and the company", () => {
    const source = readFileSync("lib/db/list-export.ts", "utf8");
    const reader = source.slice(source.indexOf("async function readContactsExport"), source.indexOf("async function readVisitsExport"));
    expect(reader).toContain("isContactStripFilter(params.filter)");
    expect(reader).toContain("getContactsStripSummary(");
    expect(reader).toContain("search: params.q");
    expect(reader).toContain("tag: params.tag");
    expect(reader).toContain("companyId,");
    expect(reader.match(/listContacts\(/g)?.length).toBe(1);
    expect(source).toContain('case "contacts":\n      return readContactsExport');
  });

  test("the export sorts the way the screen sorts", () => {
    const source = readFileSync("lib/db/list-export.ts", "utf8");
    const reader = source.slice(source.indexOf("async function readContactsExport"), source.indexOf("async function readVisitsExport"));
    expect(reader).toContain('params.sort === "name" || params.sort === "company"');
    expect(reader).toContain('params.dir === "asc" || params.dir === "desc"');
    expect(reader).toContain("contact.last_activity_at ?? \"\"");
    expect(reader).toContain("[...contacts].sort(");
    expect(reader).toContain("sortedContacts.map((contact)");
    expect(reader.match(/listContacts\(/g)?.length).toBe(1);
  });

  test("the contacts list has the download action", () => {
    const page = readFileSync("app/(client)/contacts/page.tsx", "utf8");
    expect(page).toContain('kind="contacts"');
    expect(page).toContain('filter: params.filter');
    const route = readFileSync("app/(client)/export/route.ts", "utf8");
    expect(route).toContain('contacts: { moduleId: "core_crm", featureId: "contacts" }');
    const button = readFileSync("components/client/DownloadCsvButton.tsx", "utf8");
    expect(button).toContain("Download this list");
  });
});
