import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the dashboard leads with today, then overview and follow-up pairs", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");

  assert.match(page, /title="Today"[\s\S]*?description="Start with what needs a decision first\."/);
  assert.match(page, /title="Overview"/);
  assert.match(page, /title="Follow-ups and leads"/);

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

  assert.ok(setupAt >= 0 && setupAt < todayAt, "first-run checklist stays at the top when present");
  assert.ok(todayAt < needsYouAt && needsYouAt < quickActionsAt, "today comes before quick actions");
  assert.ok(quickActionsAt < overviewAt, "quick actions stay near the top before overview");
  assert.ok(overviewAt < moneyAt && moneyAt < summaryAt, "money sits beside the counts in overview");
  assert.ok(overviewAt < workAt && workAt < followUpsAt && followUpsAt < recentAt, "follow-ups come before recent activity");
  assert.ok(recentAt > summaryAt, "recent activity closes the page");
});

test("the dashboard uses 70:30 pairs and stacks in one column on narrow screens", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");

  assert.match(page, /grid grid-cols-1 items-start gap-4 lg:grid-cols-10/);
  assert.match(page, /lg:col-span-7/);
  assert.match(page, /lg:col-span-3/);
  assert.match(page, /compact=\{invoicesOn\}/);
  assert.match(page, /compact\s*\n?\s*\?\s*"grid-cols-2"/);
  assert.match(page, /className="min-w-0 lg:col-span-7"/);
  assert.doesNotMatch(page, /lg:grid-cols-5/);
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

test("the dashboard Today row links the three counts and explains each one", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");
  const row = readFileSync("components/client/DashboardTodayRow.tsx", "utf8");

  assert.match(page, /<DashboardTodayRow items=\{todayRow\} \/>/);
  assert.ok(page.indexOf("<DashboardTodayRow") < page.indexOf("<NeedsYouToday"));
  assert.match(page, /key: "tasks",[\s\S]*?followUpHref\(\{ owner: "me" \}\)/);
  assert.match(page, /key: "visits",[\s\S]*?href: "\/visits"/);
  assert.match(page, /key: "invoices",[\s\S]*?invoiceListHref\(\{ state: "sent" \}\)/);
  assert.match(page, /userId=\{session\.data\.userId\}/);
  assert.match(row, /grid grid-cols-1 gap-px bg-hairline/);
  assert.match(row, /sm:grid-cols-3/);
  assert.match(row, /min-h-11/);
  assert.match(row, /aria-label=\{dashboardTodayRowLabel/);
  assert.match(row, /No tasks due today\./);
  assert.match(row, /No visits booked for today\./);
  assert.match(row, /No invoice is overdue\./);
  assert.match(row, /Open tasks due today assigned to you\./);
  assert.match(row, /Visits booked for today\./);
  assert.match(row, /Sent invoices past the due date with money still owed\./);
});

test("the dashboard help describes the Today row, the new order and headings", () => {
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  assert.ok(guides.includes("**Today** leads with one row of counts"));
  assert.ok(guides.includes("read the **Today** row"));
  assert.ok(guides.includes("**4 tasks due today**"));
  assert.ok(guides.includes("**No tasks due today.**"));
  assert.ok(guides.includes("Snoozed, done and archived rows are not counted."));
  assert.ok(guides.includes("The **Overview** area pairs **Money**"));
  assert.ok(guides.includes("**Follow-ups and leads** pairs **Follow-ups**"));
  assert.ok(guides.includes("**Recent activity** closes the page"));
  assert.ok(guides.includes("The title opens the contacts list."));
});
