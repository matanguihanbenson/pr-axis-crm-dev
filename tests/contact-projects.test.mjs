import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PROJECTS_EMPTY } from "@/lib/projects";

mock.module("server-only", () => ({}));
mock.module("@/components/client/projects/ProjectDialog", () => ({ ProjectDialog: () => null }));
const { ProjectsBlock } = await import("@/components/client/projects/ProjectsBlock");

const TIME_ZONE = "Asia/Manila";

test("projects block shows status, tracked hours and project links, and empties to No projects yet.", () => {
  const project = {
    id: "project-1",
    name: "Website build",
    companyId: null,
    companyName: null,
    contactId: "contact-1",
    contactName: "Ana Client",
    valueCents: null,
    startDate: null,
    dueDate: "2026-12-30",
    stage: "in_progress",
    notes: null,
    estimatedMinutes: null,
    updatedAt: "2026-12-20T10:00:00.000Z",
  };
  const html = renderToStaticMarkup(
    createElement(ProjectsBlock, {
      projects: [project],
      timeZone: TIME_ZONE,
      currency: "USD",
      emptyLine: PROJECTS_EMPTY.contact,
      hoursByProject: { "project-1": { totalMinutes: 210 } },
    }),
  );
  for (const expected of [
    "Projects",
    "Website build",
    "In progress",
    "3.5 h tracked",
    "Due Dec 30, 2026",
    'href="/projects/project-1"',
    "min-h-11",
  ]) {
    assert.ok(html.includes(expected), `the project block shows ${expected}`);
  }
  assert.equal(html.includes("No projects yet."), false);
  assert.equal(html.includes("shadow-"), false);

  assert.equal(PROJECTS_EMPTY.contact, "No projects yet.");
  const emptyHtml = renderToStaticMarkup(
    createElement(ProjectsBlock, {
      projects: [],
      timeZone: TIME_ZONE,
      currency: "USD",
      emptyLine: PROJECTS_EMPTY.contact,
      hoursByProject: {},
    }),
  );
  assert.ok(emptyHtml.includes("No projects yet."));
  assert.equal(emptyHtml.includes("shadow-"), false);

  const blockSource = readFileSync("components/client/projects/ProjectsBlock.tsx", "utf8");
  const pageBlocksSource = readFileSync("components/client/ContactPageBlocks.tsx", "utf8");
  const pageSource = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  assert.match(blockSource, /hoursByProject/);
  assert.match(blockSource, /formatHours\(hoursByProject\[project\.id\]\?\.totalMinutes \?\? 0\)/);
  assert.match(blockSource, /href=\{`\/projects\/\$\{project\.id\}`\}/);
  assert.match(pageBlocksSource, /emptyLine=\{PROJECTS_EMPTY\.contact\}/);
  assert.match(pageBlocksSource, /hoursByProject=\{hoursByProject\}/);
  assert.match(pageSource, /listProjectsForContact\(supabase, tenantId, id, record\.company_id\)/);
  assert.match(pageSource, /getProjectTimeTotals\(supabase, tenantId, \{/);
  assert.match(pageSource, /projectIds: projects\.data\.map\(\(project\) => project\.id\)/);
  const projectReader = readFileSync("lib/db/projects.ts", "utf8");
  const contactReader = projectReader.slice(
    projectReader.indexOf("async function listProjectsBy"),
    projectReader.indexOf("export function listProjectsForCompany"),
  );
  assert.match(contactReader, /request\.or\(`contact_id\.eq\.\$\{id\},company_id\.eq\.\$\{companyId\}`\)/);
  const timeReader = readFileSync("lib/db/time-entries.ts", "utf8");
  const totals = timeReader.slice(timeReader.indexOf("export async function getProjectTimeTotals"));
  assert.match(totals, /\.eq\("tenant_id", tenantId\)/);
  assert.match(totals, /\.in\("project_id", ids\)/);
  assert.match(totals, /\.not\("minutes", "is", null\)/);
});
