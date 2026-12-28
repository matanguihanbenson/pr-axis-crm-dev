import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  WEEK_AHEAD,
  weekAheadDayWords,
  weekAheadModel,
} = await import("@/lib/dashboard-week-ahead");
const { DashboardWeekAheadCard } = await import(
  "@/components/client/DashboardWeekAheadCard"
);

const TODAY = "2026-12-28";

test("day words use Today, Tomorrow, the weekday and next weekday for 5 to 7 days", () => {
  assert.equal(weekAheadDayWords(TODAY, "2026-12-28"), "Today");
  assert.equal(weekAheadDayWords(TODAY, "2026-12-29"), "Tomorrow");
  assert.equal(weekAheadDayWords(TODAY, "2026-12-30"), "Due Wednesday");
  assert.equal(weekAheadDayWords(TODAY, "2026-12-31"), "Due Thursday");
  assert.equal(weekAheadDayWords(TODAY, "2027-01-01"), "Due Friday");
  assert.equal(weekAheadDayWords(TODAY, "2027-01-02"), "Due next Saturday");
  assert.equal(weekAheadDayWords(TODAY, "2027-01-03"), "Due next Sunday");
  assert.equal(weekAheadDayWords(TODAY, "2027-01-04"), "Due next Monday");
  assert.equal(WEEK_AHEAD.empty, "Nothing is due this week.");
  assert.equal(WEEK_AHEAD.emptyLine, "Set a task from a contact.");
});

test("the week range keeps today through seven days out, sorts by day and caps at five", () => {
  const tasks = [
    { id: "late", title: "Past due task", due_date: "2026-12-27" },
    { id: "far", title: "Too far task", due_date: "2027-01-05" },
    { id: "d7", title: "Next Monday task", due_date: "2027-01-04" },
    { id: "d3", title: "Thursday task", due_date: "2026-12-31" },
    { id: "d1", title: "Tomorrow task", due_date: "2026-12-29" },
    { id: "d5", title: "Saturday task", due_date: "2027-01-02" },
    { id: "d0", title: "Call Ana Studio about the website", due_date: "2026-12-28" },
    { id: "d2", title: "Wednesday task", due_date: "2026-12-30" },
    { id: "d6", title: "Sunday task", due_date: "2027-01-03" },
    { id: "d4", title: "Friday task", due_date: "2027-01-01" },
  ];
  const model = weekAheadModel(tasks, TODAY);
  assert.deepEqual(
    model.rows.map((row) => [row.id, row.title, row.dueWords, row.href]),
    [
      ["d0", "Call Ana Studio about the website", "Today", "/tasks/d0"],
      ["d1", "Tomorrow task", "Tomorrow", "/tasks/d1"],
      ["d2", "Wednesday task", "Due Wednesday", "/tasks/d2"],
      ["d3", "Thursday task", "Due Thursday", "/tasks/d3"],
      ["d4", "Friday task", "Due Friday", "/tasks/d4"],
    ],
    "overdue and past seven days drop out, order follows the due day and only five show",
  );
  assert.equal(model.moreLine, "3 more this week.");

  const sixInWeek = weekAheadModel(
    tasks.filter((task) => ["d0", "d1", "d2", "d3", "d4", "d5"].includes(task.id)),
    TODAY,
  );
  assert.equal(sixInWeek.rows.length, 5);
  assert.equal(sixInWeek.moreLine, "1 more this week.");

  const none = weekAheadModel([tasks[0], tasks[1]], TODAY);
  assert.deepEqual(none.rows, []);
  assert.equal(none.moreLine, null);
});

test("the card lists five linked task lines and the empty week line", () => {
  const tasks = [
    { id: "t1", title: "Call Ana Studio about the website", due_date: "2026-12-30" },
    { id: "t2", title: "Send the quote", due_date: "2026-12-29" },
    { id: "t3", title: "Post the invoice", due_date: "2026-12-28" },
    { id: "t4", title: "Book the van", due_date: "2026-12-31" },
    { id: "t5", title: "Plan the shoot", due_date: "2027-01-01" },
    { id: "t6", title: "Check the deposit", due_date: "2027-01-04" },
    { id: "t7", title: "Call the supplier", due_date: "2027-01-02" },
    { id: "t8", title: "Finish the notes", due_date: "2027-01-03" },
  ];
  const html = renderToStaticMarkup(
    createElement(DashboardWeekAheadCard, { tasks, today: TODAY }),
  );
  assert.match(html, />Your week ahead</);
  assert.match(html, /Call Ana Studio about the website/);
  assert.match(html, /Due Wednesday/);
  assert.match(html, /Today/);
  assert.match(html, /Tomorrow/);
  assert.match(html, /3 more this week\./);
  assert.match(html, /href="\/tasks\/t1"/);
  assert.match(html, /href="\/tasks\/t5"/);
  assert.equal((html.match(/href="\/tasks\//g) ?? []).length, 5, "only five task rows");
  assert.doesNotMatch(html, /Check the deposit/, "the sixth task is replaced by the more line");
  assert.match(html, /min-h-11/);
  assert.match(html, /rounded-control/);
  assert.doesNotMatch(html, /shadow/);

  const emptyHtml = renderToStaticMarkup(
    createElement(DashboardWeekAheadCard, { tasks: [], today: TODAY }),
  );
  assert.match(emptyHtml, /Nothing is due this week\./);
  assert.match(emptyHtml, /Set a task from a contact\./);
  assert.doesNotMatch(emptyHtml, /href="\/tasks\//);
  assert.match(emptyHtml, /rounded-control/);
});

test("the dashboard puts Your week ahead under the money card, gated on tasks and client role", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");
  assert.match(page, /import \{ can, canSeeMoney, isClientRole \} from "@\/lib\/auth\/roles"/);
  assert.match(page, /import \{ listTasks \} from "@\/lib\/db\/tasks"/);
  assert.match(page, /const tasksOn = enabled\.includes\("core_crm"\) && features\.includes\(featureKey\("core_crm", "tasks"\)\);/);
  assert.match(page, /tasksOn && isClientRole\(role\)/);
  assert.match(page, /dueOnOrBefore: addDays\(today, 7\)/);
  assert.match(page, /ownerId: role === "client_user" \? userId : undefined/);
  assert.match(page, /<DashboardWeekAheadCard tasks=\{result\.data\.rows\} today=\{today\} \/>/);

  const overviewAt = page.indexOf('aria-labelledby="dashboard-overview-heading"');
  const moneyCardAt = page.indexOf("<YourMoneyThisMonthSection");
  const weekCardAt = page.indexOf("<YourWeekAheadSection");
  const moneyAt = page.indexOf("<MoneySection");
  const monthAt = page.indexOf("<MoneyThisMonthSection");
  assert.ok(overviewAt >= 0 && overviewAt < moneyCardAt, "the money card opens Overview");
  assert.ok(moneyCardAt < weekCardAt, "Your week ahead sits under the money card");
  assert.ok(weekCardAt < moneyAt && moneyAt < monthAt, "the other cards keep their order");

  const helper = readFileSync("lib/dashboard-week-ahead.ts", "utf8");
  assert.ok(helper.includes("Nothing is due this week."));
  assert.ok(helper.includes("Set a task from a contact."));
  assert.ok(helper.includes("/tasks/${task.id}"), "each task row opens the task page");
  assert.ok(helper.includes("more this week."));
  assert.ok(helper.includes("addDays(today, WEEK_AHEAD_DAYS)"));
});
