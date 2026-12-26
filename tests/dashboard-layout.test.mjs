import { test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

test("the dashboard leads with what needs you today, then today, overview and follow-up pairs", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");

  assert.match(page, /title="Today"[\s\S]*?description="Start with what needs a decision first\."/);
  assert.match(page, /title="Overview"/);
  assert.match(page, /title="Follow-ups and leads"/);

  const needsTodayAt = page.indexOf("<NeedsTodaySection");
  const setupAt = page.indexOf("<FirstRunChecklistSection");
  const todayAt = page.indexOf('<section aria-labelledby="dashboard-today-heading"');
  const needsYouAt = page.indexOf("<NeedsYou\n");
  const quickActionsAt = page.indexOf("<QuickActions\n");
  const overviewAt = page.indexOf('<section aria-labelledby="dashboard-overview-heading"');
  const moneyAt = page.indexOf("<MoneySection");
  const summaryAt = page.indexOf("<DashboardSummary");
  const workAt = page.indexOf('<section aria-labelledby="dashboard-work-heading"');
  const followUpsAt = page.indexOf("<FollowUpQueue");
  const recentAt = page.indexOf("<RecentActivitySection");

  assert.ok(needsTodayAt >= 0 && needsTodayAt < setupAt, "the needs-you strip sits above the checklist and today");
  assert.ok(setupAt >= 0 && setupAt < todayAt, "first-run checklist stays above today when present");
  assert.ok(todayAt < needsYouAt && needsYouAt < quickActionsAt, "today comes before quick actions");
  assert.ok(quickActionsAt < overviewAt, "quick actions stay near the top before overview");
  assert.ok(overviewAt < moneyAt && moneyAt < summaryAt, "money sits beside the counts in overview");
  assert.ok(overviewAt < workAt && workAt < followUpsAt && followUpsAt < recentAt, "follow-ups come before recent activity");
  assert.ok(recentAt > summaryAt, "recent activity closes the page");
});

test("the dashboard uses 70:30 pairs and stacks in one column on narrow screens", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");
  const needsYou = readFileSync("components/client/NeedsYouToday.tsx", "utf8");
  const todayCard = readFileSync("components/client/DashboardTodayCard.tsx", "utf8");
  const quickActions = readFileSync("components/client/DashboardQuickActions.tsx", "utf8");

  assert.equal((page.match(/grid grid-cols-1 items-start gap-4 lg:grid-cols-10/g) ?? []).length, 4);
  assert.match(page, /lg:col-span-7/);
  assert.match(page, /lg:col-span-3/);
  assert.match(page, /compact=\{invoicesOn\}/);
  assert.match(page, /compact\s*\n?\s*\?\s*"grid-cols-2"/);
  assert.match(page, /className="min-w-0 lg:col-span-7"/);
  assert.doesNotMatch(page, /lg:grid-cols-5/);

  assert.match(
    page,
    /<div className="min-w-0 lg:col-span-7">\s*<Suspense fallback=\{<PanelSkeleton label="Loading needs you today" \/>\}>/,
    "Needs you today is the wide column",
  );
  assert.match(
    page,
    /<aside className="grid min-w-0 grid-cols-1 gap-4 lg:col-span-3">\s*<Suspense fallback=\{<PanelSkeleton label="Loading today" compact \/>\}>[\s\S]*?<TodayCardSection[\s\S]*?stacked[\s\S]*?<QuickActions/,
    "Today and Quick actions stack in the narrow side column",
  );
  assert.match(page, /<MoneyThisMonthSection[\s\S]*?<YourWeekSection/);
  assert.match(page, /projectsOn \? "lg:col-span-7" : "lg:col-span-10"/, "Money this month is wide beside Your week");
  assert.match(page, /invoicesOn \? "lg:col-span-3" : "lg:col-span-10"/, "Your week is narrow beside Money this month");
  assert.match(needsYou, /stacked = false/);
  assert.match(needsYou, /!stacked && sections\.length === 4 && "xl:grid-cols-4"/);
  assert.match(todayCard, /stacked = false/);
  assert.match(todayCard, /!stacked && data\.groups\.length === 2 && "sm:grid-cols-2"/);
  assert.match(quickActions, /grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1/);
});

test("the dashboard headings link to full pages and the small cards explain themselves", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");
  const moneyCard = readFileSync("components/client/MoneyCard.tsx", "utf8");

  assert.match(page, /href=\{reporting \? "\/reports" : invoicesOn \? "\/invoices" : undefined\}/);
  assert.match(page, /href=\{pipeline \? "\/pipeline" : showAttention \? "\/contacts" : "\/reports"\}/);
  assert.match(page, /href="\/contacts"/);
  assert.match(page, /description="Where this week's leads came from\."/);
  assert.match(moneyCard, /description="What customers still owe on sent invoices\."/);
  assert.match(page, /min-h-11/);
});

test("the dashboard needs-you strip is shared, sits above the checklist and removed the old Today row", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");
  const strip = readFileSync("components/client/DashboardNeedsToday.tsx", "utf8");
  const model = readFileSync("lib/dashboard-needs-today.ts", "utf8");
  const db = readFileSync("lib/db/dashboard-needs-today.ts", "utf8");

  assert.ok(page.indexOf("<NeedsTodaySection") < page.indexOf("<FirstRunChecklistSection"));
  assert.equal(page.includes("DashboardTodayRow"), false);
  assert.equal(existsSync("components/client/DashboardTodayRow.tsx"), false);
  assert.ok(page.includes("const needsYouToday = getNeedsYouToday("));
  assert.ok(page.includes("needsYou={needsYouToday}"));
  assert.ok(db.includes("input.needsYou ??"));
  assert.ok(db.includes("countQuotesWaiting(supabase, tenantId, today)"));
  assert.ok(db.includes("dueOnOrBefore: today"));
  assert.ok(db.includes('input.role === "client_user" ? input.userId : undefined'));
  assert.ok(model.includes("canSeeMoney(input.role)"));
  assert.ok(strip.includes("min-h-11"));
  assert.ok(strip.includes("sm:grid-cols-2 lg:grid-cols-4"));
  assert.ok(strip.includes("rounded-control"));
});

test("the dashboard help describes the needs-you strip, the new order and headings", () => {
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  assert.ok(guides.includes("**What needs you today** sits at the very top"));
  assert.ok(guides.includes("**No invoices past due**"));
  assert.ok(guides.includes("**Nothing is waiting on you today.**"));
  assert.ok(guides.includes("The **Overview** area pairs **Money**"));
  assert.ok(guides.includes("**Follow-ups and leads** pairs **Follow-ups**"));
  assert.ok(guides.includes("**Recent activity** closes the page"));
  assert.ok(guides.includes("The title opens the contacts list."));
});
