import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  DASHBOARD_WEEK_COPY,
  dashboardWeekRange,
  mapDashboardWeek,
  previousMonthWeekRange,
  weekComparisonWords,
} = await import("@/lib/dashboard-time");
const { getDashboardTimeWeek } = await import("@/lib/db/dashboard-time");
const { YourWeekCard } = await import("@/components/client/YourWeekCard");

const MIGRATION = "supabase/migrations/20261223130000_time_week_fixes.sql";

test("the current week runs Monday through today in the business date", () => {
  assert.deepEqual(dashboardWeekRange("2026-12-21"), { start: "2026-12-21", end: "2026-12-21" });
  assert.deepEqual(dashboardWeekRange("2026-12-27"), { start: "2026-12-21", end: "2026-12-27" });
  assert.deepEqual(dashboardWeekRange("2026-12-31"), { start: "2026-12-28", end: "2026-12-31" });
  assert.deepEqual(dashboardWeekRange("2027-01-02"), { start: "2026-12-28", end: "2027-01-02" });
  assert.deepEqual(previousMonthWeekRange("2027-01-02"), {
    start: "2026-11-30",
    end: "2026-12-05",
  });
});

test("a running timer with no minutes is left out of every total", async () => {
  const sql = readFileSync(MIGRATION, "utf8");
  const start = sql.indexOf("function public.dashboard_time_week");
  const end = sql.indexOf("function public.time_entries_project_page", start);
  assert.ok(start >= 0 && end > start);
  const dash = sql.slice(start, end);
  assert.equal(
    (dash.match(/e\.minutes is not null/g) ?? []).length,
    2,
    "both the current-week and last-month reads require logged minutes",
  );
  assert.match(dash, /this_week as \([\s\S]*?e\.minutes is not null[\s\S]*?\)/);
  assert.match(dash, /last_month as \([\s\S]*?e\.minutes is not null[\s\S]*?\)/);
  assert.match(dash, /limit 5/);

  const mapped = mapDashboardWeek(
    {
      own_minutes: 90,
      team_minutes: 150,
      previous_own_minutes: 60,
      projects: [
        { id: "p1", name: "Landing page", minutes: 90 },
        { id: "p2", name: "Still running", minutes: null },
      ],
    },
    "client_admin",
  );
  assert.equal(mapped.ownMinutes, 90);
  assert.deepEqual(mapped.projects, [{ id: "p1", name: "Landing page", minutes: 90 }]);
});

test("staff top projects follow their own hours and the project week stops at today", () => {
  const sql = readFileSync(MIGRATION, "utf8");
  const start = sql.indexOf("function public.dashboard_time_week");
  const proj = sql.indexOf("function public.time_entries_project_page", start);
  const con = sql.indexOf("function public.time_entries_contact_page", proj);
  const dash = sql.slice(start, proj);
  const projectSql = sql.slice(proj, con);
  const contactSql = sql.slice(con);

  assert.match(
    dash,
    /top_projects as \([\s\S]*?and \(v_role = 'client_admin' or e\.created_by = v_user\)[\s\S]*?limit 5/,
  );
  for (const body of [projectSql, contactSql]) {
    assert.match(body, /v_today := \(now\(\) at time zone v_timezone\)::date/);
    assert.match(body, /spent_on <= least\(v_today, v_week_start \+ 6\)/);
    assert.match(body, /coalesce\(nullif\(btrim\(t\.timezone\), ''\), 'Asia\/Manila'\)/);
  }
  assert.equal(projectSql.includes("v_week_start + 7"), false);
  assert.equal(contactSql.includes("v_week_start + 7"), false);
});

test("only an owner gets the team total and the comparison formats one decimal", async () => {
  const raw = {
    own_minutes: 120,
    team_minutes: 180,
    previous_own_minutes: 60,
    projects: [],
  };
  assert.equal(mapDashboardWeek(raw, "client_admin").teamMinutes, 180);
  assert.equal(mapDashboardWeek(raw, "client_user").teamMinutes, null);
  assert.equal(
    weekComparisonWords(120, 60),
    `+1.0 h ${DASHBOARD_WEEK_COPY.comparedToLastMonth}`,
  );
  assert.equal(weekComparisonWords(30, 90), `-1.0 h ${DASHBOARD_WEEK_COPY.comparedToLastMonth}`);
  assert.equal(weekComparisonWords(120, 120), DASHBOARD_WEEK_COPY.sameAsLastMonth);
  assert.equal(weekComparisonWords(120, null), null);

  const ownerHtml = renderToStaticMarkup(
    createElement(YourWeekCard, {
      data: mapDashboardWeek(raw, "client_admin"),
    }),
  );
  assert.match(ownerHtml, /Your hours/);
  assert.match(ownerHtml, /Everyone&#x27;s hours/);
  assert.match(ownerHtml, /2\.0 h/);
  assert.match(ownerHtml, /3\.0 h/);
  assert.match(ownerHtml, /\+1\.0 h vs last month&#x27;s same week/);

  const staffHtml = renderToStaticMarkup(
    createElement(YourWeekCard, {
      data: mapDashboardWeek(raw, "client_user"),
    }),
  );
  assert.match(staffHtml, /Your hours/);
  assert.doesNotMatch(staffHtml, /Everyone/);
});

test("the reader asks one RPC with no business or person argument", async () => {
  const calls = [];
  const supabase = {
    async rpc(name, args) {
      calls.push({ name, args });
      return {
        data: {
          own_minutes: 45,
          team_minutes: 90,
          previous_own_minutes: 0,
          projects: [{ id: "p1", name: "Landing page", minutes: 45 }],
        },
        error: null,
      };
    },
  };
  const owner = await getDashboardTimeWeek(supabase, { role: "client_admin" });
  assert.equal(owner.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "dashboard_time_week");
  assert.equal(calls[0].args, undefined);
  if (owner.ok) {
    assert.equal(owner.data.ownMinutes, 45);
    assert.equal(owner.data.teamMinutes, 90);
  }
  const staff = await getDashboardTimeWeek(supabase, { role: "client_user" });
  assert.equal(staff.ok, true);
  if (staff.ok) assert.equal(staff.data.teamMinutes, null);
});

test("the card shows the empty line, the two links and no zero hours", () => {
  const html = renderToStaticMarkup(
    createElement(YourWeekCard, {
      data: { ownMinutes: 0, teamMinutes: 0, previousOwnMinutes: 0, projects: [] },
    }),
  );
  assert.match(html, /Your week/);
  assert.match(html, /No time logged this week\./);
  assert.match(html, /href="\/tasks"/);
  assert.match(html, /Start a timer/);
  assert.match(html, /href="\/projects"/);
  assert.match(html, /See the time/);
  assert.doesNotMatch(html, /Your hours/);
  assert.doesNotMatch(html, /0\.0 h/);
});

test("project rows link to the project and Show the rest expands loaded rows", () => {
  const projects = Array.from({ length: 7 }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Project ${index + 1}`,
    minutes: (7 - index) * 30,
  }));
  const html = renderToStaticMarkup(
    createElement(YourWeekCard, {
      data: mapDashboardWeek(
        {
          own_minutes: 840,
          team_minutes: 840,
          previous_own_minutes: 360,
          projects,
        },
        "client_admin",
      ),
    }),
  );
  assert.match(html, /href="\/projects\/p1"/);
  assert.match(html, /Project 1/);
  assert.match(html, /Project 7/);
  assert.match(html, /3\.5 h/);
  assert.match(html, /<details/);
  assert.ok(html.indexOf("Show the rest") < html.indexOf("Project 6"), "the extra rows sit behind the disclosure");
  assert.ok(html.indexOf("Project 1") < html.indexOf("Show the rest"), "the top five stay visible");
});

test("the dashboard places the card after money and before recent activity under the projects gate", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");
  const moneyAt = page.indexOf("<MoneySection");
  const weekAt = page.indexOf("<YourWeekSection");
  const recentAt = page.indexOf("<RecentActivitySection");
  assert.ok(moneyAt >= 0 && moneyAt < weekAt && weekAt < recentAt);
  assert.match(page, /const projectsOn =\s*\n\s*enabled\.includes\("core_crm"\) && features\.includes\(featureKey\("core_crm", "projects"\)\)/);
  assert.match(page, /\{projectsOn && \(/);
  assert.match(page, /<Suspense fallback=\{<PanelSkeleton label="Loading your week" \/>\}>/);
  assert.equal((page.match(/getDashboardTimeWeek\(db,/g) ?? []).length, 1, "one added read for the page");
});
