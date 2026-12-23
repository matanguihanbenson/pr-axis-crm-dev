import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

const { ProjectListSummary } = await import("@/components/client/projects/ProjectListSummary");
const { ProjectRowLine } = await import("@/components/client/projects/ProjectRowLine");
const {
  PROJECT_LIST_EMPTY,
  PROJECT_STRIP,
  PROJECT_STRIP_FILTERS,
  isOverEstimate,
  projectCountWords,
  projectEstimateLine,
  projectInMonth,
  projectListHref,
  projectMonthProfitCents,
  projectPeopleWords,
  projectProfitLine,
  projectRowFacts,
  projectStripEmptyLine,
  projectStripHref,
  projectStripLabel,
  projectStripMonths,
  projectStripSummary,
  projectStripWeek,
} = await import("@/lib/project-list");
const { jobProfit, projectMoneyTotals } = await import("@/lib/projects");
const { getReportTime } = await import("@/lib/db/reports-time");
const { formatHours, weekStartDate } = await import("@/lib/time-entries");
const { reportTimeRange } = await import("@/lib/report-time");
const { formatMoney } = await import("@/lib/utils/money");

const ZERO_SUMMARY = {
  activeCount: 0,
  weekMinutes: 0,
  weekPeopleCount: 0,
  monthProfitCents: 0,
  overEstimateCount: 0,
};

test("the four strip numbers follow active, week, month and estimate rules", () => {
  assert.deepEqual(projectStripMonths("2026-12-23"), {
    thisMonth: "2026-12",
    thisMonthStart: "2026-12-01",
    nextMonthStart: "2027-01-01",
  });
  assert.equal(projectInMonth("2026-12-01", "2026-12-23"), true);
  assert.equal(projectInMonth("2026-11-30", "2026-12-23"), false);
  assert.equal(projectInMonth(null, "2026-12-23"), false);

  assert.equal(isOverEstimate(90, 60), true);
  assert.equal(isOverEstimate(60, 60), false, "equal is not over");
  assert.equal(isOverEstimate(90, null), false, "no estimate never counts");

  assert.equal(projectStripWeek("2026-12-23").from, "2026-12-21");
  const reportWeek = reportTimeRange("this_week", "2026-12-23");
  assert.deepEqual(projectStripWeek("2026-12-23"), { from: reportWeek.from, to: reportWeek.to });

  const monthProfit = projectMonthProfitCents(
    [
      { startDate: "2026-12-02", leftCents: 30000 },
      { startDate: "2026-12-20", leftCents: -5000 },
      { startDate: "2026-11-20", leftCents: 90000 },
      { startDate: null, leftCents: 40000 },
    ],
    "2026-12-23",
  );
  assert.equal(monthProfit, 25000, "only this month's projects are added");

  const summary = projectStripSummary({
    activeCount: 2,
    weekMinutes: 150,
    weekPeopleCount: 2,
    monthProfitCents: 25000,
    overEstimateCount: 1,
  });
  assert.deepEqual(summary, {
    activeCount: 2,
    weekMinutes: 150,
    weekPeopleCount: 2,
    monthProfitCents: 25000,
    overEstimateCount: 1,
  });
  assert.equal(projectCountWords(1), "1 project");
  assert.equal(projectCountWords(3), "3 projects");
  assert.equal(projectPeopleWords(2), "2 people tracked");
});

test("the strip shows all four numbers, including zero, with labels and people count", () => {
  const html = renderToStaticMarkup(
    createElement(ProjectListSummary, {
      summary: {
        activeCount: 2,
        weekMinutes: 150,
        weekPeopleCount: 2,
        monthProfitCents: 250000,
        overEstimateCount: 1,
      },
      currency: "PHP",
    }),
  );
  for (const item of PROJECT_STRIP) assert.ok(html.includes(item.label), item.label);
  assert.ok(html.includes("2"));
  assert.ok(html.includes(formatHours(150)));
  assert.ok(html.includes("2 people tracked"));
  assert.ok(html.includes(formatMoney(2500, "PHP")));
  assert.ok(html.includes("1 project"));
  assert.equal((html.match(/<a /g) ?? []).length, 4);
  assert.match(html, /rounded-control/);
  assert.match(html, /min-h-11/);
  assert.equal(html.includes("shadow"), false);

  const zeroHtml = renderToStaticMarkup(
    createElement(ProjectListSummary, { summary: ZERO_SUMMARY, currency: "PHP" }),
  );
  assert.equal((zeroHtml.match(/<a /g) ?? []).length, 4, "every press remains when all are zero");
  assert.ok(zeroHtml.includes(formatMoney(0, "PHP")));
  assert.ok(zeroHtml.includes(formatHours(0)));
  assert.ok(zeroHtml.includes("0 people tracked"));
});

test("a press filters the list in the URL, a second press clears it, and zero has a plain line", () => {
  assert.deepEqual(
    Object.fromEntries(
      PROJECT_STRIP_FILTERS.map((filter) => [filter, projectStripHref({ filter, active: false })]),
    ),
    {
      active: "/projects?filter=active",
      "hours-week": "/projects?filter=hours-week",
      "profit-month": "/projects?filter=profit-month",
      "over-estimate": "/projects?filter=over-estimate",
    },
  );
  assert.equal(projectStripHref({ filter: "active", active: true }), "/projects");
  assert.equal(projectListHref({ filter: "active", page: 2 }), "/projects?filter=active&page=2");
  assert.equal(projectListHref({ stage: "review", filter: "active" }), "/projects?stage=review&filter=active");
  assert.equal(projectListHref({}), "/projects");
  assert.equal(projectStripLabel("hours-week"), "Hours this week");
  assert.equal(projectStripEmptyLine("active"), "No projects are in progress.");
  assert.equal(projectStripEmptyLine("hours-week"), "No time tracked this week.");
  assert.equal(projectStripEmptyLine("profit-month"), "No job profit this month.");
  assert.equal(projectStripEmptyLine("over-estimate"), "No project is over its estimate.");
  assert.equal(PROJECT_LIST_EMPTY.active, "No projects are in progress.");

  const activeHtml = renderToStaticMarkup(
    createElement(ProjectListSummary, {
      summary: ZERO_SUMMARY,
      currency: "PHP",
      activeFilter: "over-estimate",
    }),
  );
  assert.match(activeHtml, /aria-current="true"/);
  assert.match(activeHtml, /href="\/projects"/);
  assert.match(activeHtml, /href="\/projects\?filter=active"/);
});

test("a row line shows over estimate and Job profit only when true, and nothing otherwise", () => {
  assert.equal(projectEstimateLine(60, 60), null);
  assert.equal(projectEstimateLine(120, null), null);
  assert.equal(
    projectEstimateLine(120, 60),
    "Over estimate: 2.0 h tracked of 1.0 h estimated.",
  );
  const profit = jobProfit(
    projectMoneyTotals([
      { state: "paid", totalCents: 50000, paidCents: 50000, owedCents: 0, currency: "PHP", paidByPayments: true },
    ]),
    [{ amountCents: 10000, currency: "PHP" }],
    "PHP",
  );
  assert.equal(projectProfitLine(profit, "PHP"), `Job profit: ${formatMoney(400, "PHP")}`);
  assert.equal(projectProfitLine(jobProfit(projectMoneyTotals([]), [], "PHP"), "PHP"), null);

  const both = projectRowFacts({
    totalMinutes: 120,
    estimatedMinutes: 60,
    profit,
    currency: "PHP",
  });
  assert.ok(both.overEstimate?.includes("Over estimate:"));
  assert.ok(both.jobProfit?.includes("Job profit:"));
  const bothHtml = renderToStaticMarkup(createElement(ProjectRowLine, { facts: both }));
  assert.ok(bothHtml.includes("Over estimate:"));
  assert.ok(bothHtml.includes("Job profit:"));
  assert.equal((bothHtml.match(/<span/g) ?? []).length, 1, "one quiet line");

  const noneHtml = renderToStaticMarkup(
    createElement(ProjectRowLine, { facts: { overEstimate: null, jobProfit: null } }),
  );
  assert.equal(noneHtml, "", "nothing shows when neither applies");

  const overOnly = renderToStaticMarkup(
    createElement(ProjectRowLine, {
      facts: { overEstimate: projectEstimateLine(120, 60), jobProfit: null },
    }),
  );
  assert.ok(overOnly.includes("Over estimate:"));
  assert.equal(overOnly.includes("Job profit:"), false);
});

test("the Projects page reuses the report, project and job profit readers and keeps URL state", () => {
  const page = readFileSync("app/(client)/projects/page.tsx", "utf8");
  const db = readFileSync("lib/db/projects.ts", "utf8");
  const strip = readFileSync("components/client/projects/ProjectListSummary.tsx", "utf8");
  const list = readFileSync("lib/project-list.ts", "utf8");
  const migration = readFileSync("supabase/migrations/20261223310000_project_strip.sql", "utf8");
  const dialog = readFileSync("components/client/projects/ProjectDialog.tsx", "utf8");

  assert.match(page, /getReportTime\(supabase, \{ range: reportTimeRange\("this_week", today\) \}\)/);
  assert.match(page, /listProjectOverEstimateIds\(supabase, tenant\.id\)/);
  assert.match(page, /listProjectStripBase\(supabase, tenant\.id\)/);
  assert.match(page, /getProjectJobProfits\(/);
  assert.match(page, /projectInMonth\(project\.startDate, today\)/);
  assert.match(page, /projectMonthProfitCents\(/);
  assert.match(page, /<ProjectListSummary/);
  assert.match(page, /<ProjectRowLine/);
  assert.match(page, /Showing:/);
  assert.match(page, /clear the filter/);
  assert.match(page, /stripEmpty/);
  assert.match(page, /listProjectsPage\(supabase, tenant\.id, \{[\s\S]*?filter,[\s\S]*?weekStart: weekStartDate\(today\),/);
  assert.match(db, /if \(options\.filter === "active"\)/);
  assert.match(db, /if \(options\.filter === "profit-month"\)/);
  assert.match(db, /options\.filter === "over-estimate"/);
  assert.match(db, /options\.filter === "hours-week"/);
  assert.match(db, /from\("project_over_estimate_projects"\)/);
  assert.match(db, /rpc\("project_strip_week_projects"/);
  assert.match(db, /from\("projects"\)[\s\S]*?estimated_minutes/);
  assert.match(db, /getProjectMoney\(supabase, tenantId/);
  assert.match(db, /listExpenses\(supabase, tenantId/);
  assert.match(db, /jobProfit\(money, costs/);
  assert.equal(db.includes(".limit(2000)"), false, "the strip readers do not cap rows");
  assert.match(strip, /aria-current/);
  assert.equal(strip.includes("shadow"), false);
  assert.equal(list.includes("supabase"), false, "the strip helper is pure");
  assert.match(dialog, /label="Estimated hours"/);
  assert.match(migration, /estimated_minutes integer/);
  assert.match(migration, /create or replace view public\.project_time_totals/);
  assert.match(migration, /create or replace view public\.project_over_estimate_projects/);
  assert.match(migration, /security_invoker = true/);
  assert.match(migration, /e\.minutes is not null/);
  assert.match(migration, /notify pgrst, 'reload schema'/);
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP project strip database test: Supabase environment is not set.");
} else {
  const {
    createProject,
    getProject,
    getProjectJobProfits,
    getProjectMoney,
    listProjectOverEstimateIds,
    listProjectStripBase,
    listProjectWeekProjectIds,
    listProjectsPage,
  } = await import("@/lib/db/projects");
  const { listExpenses } = await import("@/lib/db/expenses");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stamp = Date.now();
  const tenants = [];
  const users = [];
  let tenantId;
  let owner;
  let companyId;
  let contactId;
  let projectId;
  let otherProjectId;
  let expectedLeft = 0;

  beforeAll(async () => {
    const tenant = await service
      .from("tenants")
      .insert({
        business_name: `Projects Strip QA ${stamp}`,
        slug: `projects-strip-qa-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        currency_code: "PHP",
      })
      .select("id")
      .single();
    assert.equal(tenant.error, null, String(tenant.error));
    tenantId = tenant.data.id;
    tenants.push(tenantId);

    const email = `projects-strip-${stamp}@example.com`;
    const password = `ProjectsStrip-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId })
      .eq("id", created.data.user.id);
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    owner = { client, userId: created.data.user.id };

    const company = await service
      .from("companies")
      .insert({ tenant_id: tenantId, name: `Strip Co ${stamp}` })
      .select("id")
      .single();
    companyId = company.data.id;
    const suffix = String(stamp).slice(-8);
    const contact = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name: `Strip Person ${stamp}`,
        phone: `+1677${suffix}`,
        source: "manual",
        lifecycle: "lead",
        company_id: companyId,
      })
      .select("id")
      .single();
    contactId = contact.data.id;

    const project = await createProject(owner.client, tenantId, {
      name: `Estimated project ${stamp}`,
      companyId,
      contactId,
      valueCents: 500000,
      startDate: "2026-12-05",
      dueDate: "2026-12-31",
      stage: "in_progress",
      notes: null,
      estimatedMinutes: 60,
    });
    assert.equal(project.ok, true, JSON.stringify(project));
    projectId = project.data.id;
    const other = await createProject(owner.client, tenantId, {
      name: `No estimate project ${stamp}`,
      companyId,
      contactId,
      valueCents: null,
      startDate: "2026-11-05",
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    assert.equal(other.ok, true, JSON.stringify(other));
    otherProjectId = other.data.id;

    const entries = await service.from("time_entries").insert([
      { tenant_id: tenantId, project_id: projectId, spent_on: "2026-12-23", minutes: 50, created_by: owner.userId },
      { tenant_id: tenantId, project_id: projectId, spent_on: "2026-12-23", minutes: 30, created_by: owner.userId },
    ]);
    assert.equal(entries.error, null, String(entries.error));

    const invoice = await service.from("customer_invoices").insert({
      tenant_id: tenantId,
      number: `INV-STRIP-${stamp}`,
      company_id: companyId,
      contact_id: contactId,
      issue_date: "2026-12-02",
      due_date: "2026-12-20",
      currency: "PHP",
      state: "paid",
      total_cents: 50000,
      sent_at: "2026-12-02T10:00:00Z",
      paid_at: "2026-12-10T10:00:00Z",
      paid_by_payments: false,
    });
    assert.equal(invoice.error, null, String(invoice.error));
    const expense = await service.from("expenses").insert({
      tenant_id: tenantId,
      spent_on: "2026-12-10",
      paid_to: `Vendor ${stamp}`,
      amount_cents: 10000,
      currency: "PHP",
      category: "software",
      project_id: projectId,
      contact_id: contactId,
      created_by: owner.userId,
    });
    assert.equal(expense.error, null, String(expense.error));
    expectedLeft = 40000;
  });

  afterAll(async () => {
    if (owner?.client) await owner.client.auth.signOut();
    for (const id of tenants) {
      await service.from("time_entries").delete().eq("tenant_id", id);
      await service.from("expenses").delete().eq("tenant_id", id);
      await service.from("customer_invoices").delete().eq("tenant_id", id);
      await service.from("projects").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
      await service.from("companies").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the estimate round-trips and the strip numbers agree with the project page and Reports Time", async () => {
    const read = await getProject(owner.client, tenantId, projectId);
    assert.equal(read.ok, true, JSON.stringify(read));
    if (read.ok) assert.equal(read.data?.estimatedMinutes, 60);

    const today = "2026-12-23";
    const week = projectStripWeek(today);

    // Hours this week and people count come from the Reports Time reader.
    const report = await getReportTime(owner.client, { range: reportTimeRange("this_week", today) });
    assert.equal(report.ok, true, JSON.stringify(report));
    if (!report.ok) return;
    assert.equal(report.data.totalMinutes, 80);
    assert.equal(report.data.peopleCount, 1);
    const weekIds = await listProjectWeekProjectIds(owner.client, week.from, week.to);
    assert.equal(weekIds.ok, true, JSON.stringify(weekIds));
    if (weekIds.ok) assert.deepEqual(weekIds.data, [projectId]);

    // Job profit comes from the same readers the project page uses.
    const money = await getProjectMoney(owner.client, tenantId, { companyId, contactId, today });
    assert.equal(money.ok, true, JSON.stringify(money));
    const costs = await listExpenses(owner.client, tenantId, { page: 1, pageSize: 2000, projectId });
    assert.equal(costs.ok, true, JSON.stringify(costs));
    if (!money.ok || !costs.ok) return;
    const pageProfit = jobProfit(money.data, costs.data.rows, "PHP");
    assert.equal(pageProfit.leftCents, expectedLeft);

    const profits = await getProjectJobProfits(
      owner.client,
      tenantId,
      [{ id: projectId, companyId, contactId }],
      { today, currency: "PHP", includeCosts: true },
    );
    assert.equal(profits.ok, true, JSON.stringify(profits));
    if (!profits.ok) return;
    assert.equal(profits.data[projectId].leftCents, pageProfit.leftCents);
    assert.equal(profits.data[projectId].leftCents, expectedLeft);

    const base = await listProjectStripBase(owner.client, tenantId);
    assert.equal(base.ok, true, JSON.stringify(base));
    if (!base.ok) return;
    const monthRows = base.data.filter((row) => projectInMonth(row.startDate, today));
    assert.deepEqual(monthRows.map((row) => row.id), [projectId]);
    assert.equal(
      projectMonthProfitCents(
        monthRows.map((row) => ({ startDate: row.startDate, leftCents: profits.data[row.id]?.leftCents ?? 0 })),
        today,
      ),
      expectedLeft,
    );

    // Over estimate: 80 tracked minutes is over the 60 minute estimate.
    const over = await listProjectOverEstimateIds(owner.client, tenantId);
    assert.equal(over.ok, true, JSON.stringify(over));
    if (over.ok) assert.deepEqual(over.data, [projectId]);

    // Every strip press filters the list.
    const active = await listProjectsPage(owner.client, tenantId, { filter: "active", today });
    assert.equal(active.ok, true, JSON.stringify(active));
    if (active.ok) {
      assert.equal(active.data.counts.in_progress, 1, "the Active number is the in-progress count");
      assert.deepEqual(active.data.rows.map((row) => row.id), [projectId]);
    }
    const overList = await listProjectsPage(owner.client, tenantId, { filter: "over-estimate", today });
    assert.equal(overList.ok, true, JSON.stringify(overList));
    if (overList.ok) assert.deepEqual(overList.data.rows.map((row) => row.id), [projectId]);
    const weekList = await listProjectsPage(owner.client, tenantId, {
      filter: "hours-week",
      today,
      weekStart: week.from,
    });
    assert.equal(weekList.ok, true, JSON.stringify(weekList));
    if (weekList.ok) assert.deepEqual(weekList.data.rows.map((row) => row.id), [projectId]);
    const profitList = await listProjectsPage(owner.client, tenantId, { filter: "profit-month", today });
    assert.equal(profitList.ok, true, JSON.stringify(profitList));
    if (profitList.ok) {
      assert.deepEqual(profitList.data.rows.map((row) => row.id), [projectId]);
      assert.equal(profitList.data.rows.some((row) => row.id === otherProjectId), false);
    }
  });

  test("the page's Hours this week filter counts the whole business week, not only today", async () => {
    const today = "2026-12-23";
    const week = projectStripWeek(today);
    const earlierThisWeek = await service.from("time_entries").insert({
      tenant_id: tenantId,
      project_id: projectId,
      spent_on: week.from,
      minutes: 45,
      created_by: owner.userId,
    });
    assert.equal(earlierThisWeek.error, null, String(earlierThisWeek.error));
    const lastWeek = await service.from("time_entries").insert({
      tenant_id: tenantId,
      project_id: otherProjectId,
      spent_on: "2026-12-14",
      minutes: 90,
      created_by: owner.userId,
    });
    assert.equal(lastWeek.error, null, String(lastWeek.error));

    const report = await getReportTime(owner.client, { range: reportTimeRange("this_week", today) });
    assert.equal(report.ok, true, JSON.stringify(report));
    if (report.ok) assert.equal(report.data.totalMinutes, 125, "the whole week is counted");

    // The page passes today and weekStartDate(today), so the filter counts Monday to today.
    const pageList = await listProjectsPage(owner.client, tenantId, {
      stage: null,
      page: 1,
      filter: "hours-week",
      today,
      weekStart: weekStartDate(today),
    });
    assert.equal(pageList.ok, true, JSON.stringify(pageList));
    if (pageList.ok) {
      assert.deepEqual(
        pageList.data.rows.map((row) => row.id),
        [projectId],
        "hours on Monday count and only last week's project is left out",
      );
    }
  });
}
