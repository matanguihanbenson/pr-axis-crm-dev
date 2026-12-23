import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReportTimeTab } from "@/components/client/reports/ReportTimeTab";
import {
  REPORT_TIME_PAGE_SIZE,
  formatReportTimeDates,
  mapReportTime,
  reportTimeHref,
  reportTimeLimit,
  reportTimeRange,
} from "@/lib/report-time";
import { formatHours } from "@/lib/time-entries";

test("time report ranges follow week, month and custom edges", () => {
  assert.deepEqual(reportTimeRange("this_week", "2026-12-23"), {
    key: "this_week",
    from: "2026-12-21",
    to: "2026-12-23",
  });
  assert.deepEqual(reportTimeRange("this_week", "2026-12-21"), {
    key: "this_week",
    from: "2026-12-21",
    to: "2026-12-21",
  });
  assert.deepEqual(reportTimeRange("this_week", "2026-12-27"), {
    key: "this_week",
    from: "2026-12-21",
    to: "2026-12-27",
  });
  assert.deepEqual(reportTimeRange("last_month", "2026-12-15"), {
    key: "last_month",
    from: "2026-11-01",
    to: "2026-11-30",
  });
  assert.deepEqual(reportTimeRange("last_month", "2026-01-10"), {
    key: "last_month",
    from: "2025-12-01",
    to: "2025-12-31",
  });
  assert.deepEqual(reportTimeRange("last_month", "2024-03-31"), {
    key: "last_month",
    from: "2024-02-01",
    to: "2024-02-29",
  });
  assert.deepEqual(
    reportTimeRange("custom", "2026-12-15", { from: "2026-12-01", to: "2026-12-31" }),
    { key: "custom", from: "2026-12-01", to: "2026-12-31" },
  );
  assert.deepEqual(
    reportTimeRange("custom", "2026-12-15", { from: "2026-12-31", to: "2026-12-01" }),
    { key: "custom", from: "2026-12-01", to: "2026-12-31" },
  );
  assert.equal(
    formatReportTimeDates({ key: "last_month", from: "2026-11-01", to: "2026-11-30" }),
    "1 November 2026 to 30 November 2026",
  );
});

test("running timers are left out and report totals stay in one decimal", () => {
  const range = reportTimeRange("this_week", "2026-12-23");
  const data = mapReportTime(
    {
      totalMinutes: 150,
      peopleCount: 2,
      projectsCount: 1,
      projects: [
        { id: "project-1", name: "Website build", minutes: 90, people: 2 },
        { id: "project-2", name: "Running project", minutes: null, people: 1 },
      ],
      people: [
        { id: "user-1", name: "Mia Person", minutes: 60, projects: 1 },
        { id: "user-2", name: "Running timer", minutes: null, projects: 0 },
      ],
    },
    range,
  );

  assert.equal(data.totalMinutes, 150);
  assert.equal(formatHours(data.totalMinutes), "2.5 h");
  assert.equal(data.projects.length, 1);
  assert.equal(data.projects[0].totalMinutes, 90);
  assert.equal(formatHours(data.projects[0].totalMinutes), "1.5 h");
  assert.equal(data.projects[0].href, "/projects/project-1");
  assert.equal(data.projects[0].peopleCount, 2);
  assert.equal(data.people.length, 1);
  assert.equal(data.people[0].totalMinutes, 60);
  assert.equal(formatHours(data.people[0].totalMinutes), "1.0 h");
  assert.equal(data.projectsHasMore, false);
  assert.equal(data.peopleHasMore, true);

  const sql = readFileSync("supabase/migrations/20261222150000_reports_time.sql", "utf8");
  assert.match(sql, /e\.minutes is not null/);
  assert.match(sql, /e\.spent_on >= v_from/);
  assert.match(sql, /e\.spent_on <= v_to/);
  assert.match(sql, /app_current_tenant_id\(\)/);
  assert.equal(sql.includes("p_tenant"), false);
});

test("an empty range shows No time in this range and the empty mapping has no rows", () => {
  const range = reportTimeRange("this_week", "2026-12-23");
  const empty = mapReportTime(
    { totalMinutes: 0, peopleCount: 0, projectsCount: 0, projects: [], people: [] },
    range,
  );
  assert.equal(empty.totalMinutes, 0);
  assert.deepEqual(empty.projects, []);
  assert.deepEqual(empty.people, []);
  assert.equal(empty.projectsHasMore, false);
  assert.equal(empty.peopleHasMore, false);

  const html = renderToStaticMarkup(
    createElement(ReportTimeTab, {
      data: empty,
      rangeSlug: "this_month",
      projectLimit: REPORT_TIME_PAGE_SIZE,
      personLimit: REPORT_TIME_PAGE_SIZE,
    }),
  );
  assert.ok(html.includes("No time in this range."));
  assert.ok(html.includes("Change the dates"));
});

test("the Time tab shows one-decimal rows, links projects, and pages each group on the server", () => {
  const range = reportTimeRange("this_week", "2026-12-23");
  const data = mapReportTime(
    {
      totalMinutes: 150,
      peopleCount: 30,
      projectsCount: 30,
      projects: [{ id: "project-1", name: "Website build", minutes: 90, people: 2 }],
      people: [{ id: "user-1", name: "Mia Person", minutes: 60, projects: 1 }],
    },
    range,
  );
  const html = renderToStaticMarkup(
    createElement(ReportTimeTab, {
      data,
      rangeSlug: "this_month",
      projectLimit: REPORT_TIME_PAGE_SIZE,
      personLimit: REPORT_TIME_PAGE_SIZE,
    }),
  );
  assert.ok(html.includes("1.5 h"));
  assert.ok(html.includes("2 people"));
  assert.ok(html.includes("1 project"));
  assert.ok(html.includes('href="/projects/project-1"'));
  assert.ok(html.includes("This week"));
  assert.ok(html.includes("Last month"));
  assert.ok(html.includes("Custom dates"));
  assert.ok(html.includes("Show more"));
  assert.ok(html.includes("showProjects=50"));
  assert.ok(html.includes("showPeople=50"));
  assert.equal(reportTimeLimit(undefined), 25);
  assert.equal(reportTimeLimit("50"), 50);
  assert.equal(reportTimeLimit("30"), 50);
  assert.ok(
    reportTimeHref({
      rangeSlug: "this_month",
      range: "custom",
      from: "2026-12-01",
      to: "2026-12-31",
      projectLimit: 50,
    }).includes("showProjects=50"),
  );

  const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
  assert.match(page, /const timeZone = tenant\.timezone \?\? "Asia\/Manila";/);
  assert.equal(page.includes('tenant.timezone ?? "UTC"'), false);
  assert.ok(page.includes("REPORT_TIME_COPY.tab"));
  assert.ok(page.includes('featureKey("core_crm", "projects")'));
  assert.ok(page.includes('params.view === "time" && projectsOn'));
  assert.ok(page.includes("getReportTime(supabase"));
  assert.ok(page.includes("view === \"time\" && timeResult"));
  const reader = readFileSync("lib/db/reports-time.ts", "utf8");
  assert.equal((reader.match(/\.rpc\("reports_time"/g) ?? []).length, 1);
  assert.equal(reader.includes("p_tenant"), false);

  const tasksPage = readFileSync("app/(client)/tasks/page.tsx", "utf8");
  assert.match(tasksPage, /const timeZone = tenant\.timezone \?\? "Asia\/Manila";/);
  assert.equal(tasksPage.includes('tenant.timezone ?? "UTC"'), false);
});
