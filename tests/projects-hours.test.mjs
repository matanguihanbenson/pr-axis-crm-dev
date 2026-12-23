import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProjectHoursCell } from "@/components/client/projects/ProjectHoursCell";
import {
  formatHours,
  projectTimeTotalsByProject,
  weekStartDate,
} from "@/lib/time-entries";

test("project hours use the shared Monday-to-today week and leave running timers out", () => {
  const today = "2026-12-23";
  const weekStart = weekStartDate(today);
  const totals = projectTimeTotalsByProject(
    [
      { projectId: "a", minutes: 90, spentOn: "2026-12-21" },
      { projectId: "a", minutes: 60, spentOn: "2026-12-27" },
      { projectId: "a", minutes: 30, spentOn: "2026-12-20" },
      { projectId: "a", minutes: 40, spentOn: "2026-12-23" },
      { projectId: "a", minutes: 10, spentOn: "2026-12-24" },
      { projectId: "a", minutes: null, spentOn: "2026-12-21" },
      { projectId: "b", minutes: null, spentOn: "2026-12-22" },
      { projectId: "outside", minutes: 60, spentOn: "2026-12-21" },
    ],
    ["a", "b", "zero"],
    weekStart,
    today,
  );

  assert.deepEqual(totals, {
    a: { totalMinutes: 230, weekMinutes: 130 },
    b: { totalMinutes: 0, weekMinutes: 0 },
    zero: { totalMinutes: 0, weekMinutes: 0 },
  });
});

test("project hours show one decimal and an empty project reads No time yet", () => {
  assert.equal(formatHours(150), "2.5 h");
  assert.equal(formatHours(180), "3.0 h");

  const filled = renderToStaticMarkup(
    createElement(ProjectHoursCell, {
      totals: { totalMinutes: 180, weekMinutes: 150 },
    }),
  );
  assert.match(filled, /3\.0 h total/);
  assert.match(filled, /2\.5 h this week/);
  assert.equal(filled.includes("No time yet"), false);

  const empty = renderToStaticMarkup(
    createElement(ProjectHoursCell, {
      totals: { totalMinutes: 0, weekMinutes: 0 },
    }),
  );
  assert.ok(empty.includes("No time yet"));
  assert.equal(empty.includes("0.0 h"), false);

  const missing = renderToStaticMarkup(createElement(ProjectHoursCell, {}));
  assert.ok(missing.includes("No time yet"));
});

test("an empty project list returns no rows and the list reader asks one batched query", () => {
  assert.deepEqual(projectTimeTotalsByProject([], [], weekStartDate("2026-12-21")), {});

  const reader = readFileSync("lib/db/time-entries.ts", "utf8");
  const start = reader.indexOf("export async function getProjectTimeTotals");
  const end = reader.indexOf("export async function findTaskForTime", start);
  assert.ok(start >= 0 && end > start);
  const batch = reader.slice(start, end);
  assert.equal((batch.match(/\.from\("time_entries"\)/g) ?? []).length, 1);
  assert.match(batch, /\.in\("project_id", ids\)/);
  assert.match(batch, /\.not\("minutes", "is", null\)/);
  assert.match(batch, /projectTimeTotalsByProject\(/);

  const page = readFileSync("app/(client)/projects/page.tsx", "utf8");
  assert.match(page, /showHours && rows\.length > 0/);
  assert.match(page, /getProjectTimeTotals\(supabase, tenant\.id/);
  assert.match(page, /header: "Hours"/);
  assert.match(page, /\.\.\.\(showHours/);
  assert.match(page, /const today = dateInZone\(new Date\(\), timeZone\)/);
  assert.match(page, /weekStart: weekStartDate\(today\),[\s\S]*?today,/);

  const card = readFileSync("components/client/projects/ProjectTimeCard.tsx", "utf8");
  assert.match(card, /isDateInWeek\(entry\.spentOn, weekStart, today\)/);
});
