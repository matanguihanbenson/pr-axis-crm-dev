import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { listExportFilename } from "@/lib/list-export-name";

describe("the projects export", () => {
  test("names each project view", () => {
    expect(listExportFilename("projects", "owes", "2026-12-26")).toBe("projects-owe-you-money.csv");
    expect(listExportFilename("projects", "in_progress", "2026-12-26")).toBe("projects-in-progress.csv");
    expect(listExportFilename("projects", "done", "2026-12-26")).toBe("projects-done.csv");
    expect(listExportFilename("projects", null, "2026-12-26")).toBe("projects-2026-12-26.csv");
  });

  test("the reader follows the view, the order and the search word", () => {
    const source = readFileSync("lib/db/list-export.ts", "utf8");
    const reader = source.slice(source.indexOf("async function readProjectsExport"), source.indexOf("async function readVisitsExport"));
    expect(reader).toContain("projectView(params.stage ?? null, params.filter ?? null)");
    expect(reader).toContain("projectSort(params.sort)");
    expect(reader).toContain("search: params.q ?? null");
    expect(reader).toContain("readProjectOwed(");
    expect(reader).toContain('"Value", "Currency"');
    expect(source).toContain("case \"projects\":");
  });

  test("the projects list has the download action and the route allows it", () => {
    const page = readFileSync("app/(client)/projects/page.tsx", "utf8");
    expect(page).toContain('kind="projects"');
    expect(page).toContain("stage: view");
    const route = readFileSync("app/(client)/export/route.ts", "utf8");
    expect(route).toContain('projects: { moduleId: "core_crm", featureId: "projects" }');
  });
});
