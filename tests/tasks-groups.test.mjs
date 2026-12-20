import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));
mock.module("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
  usePathname: () => "/tasks",
  useSearchParams: () => new URLSearchParams(),
  redirect: () => {},
  notFound: () => {},
}));

const {
  TASK_EMPTY,
  TASK_GROUPS,
  groupTasks,
  taskDueWords,
  taskGroup,
} = await import("@/lib/db/tasks");
const { TaskList } = await import("@/components/client/tasks/TaskList");
const { taskCompletionAction } = await import("@/components/client/tasks/useTaskCompletion");
const { ToastProvider } = await import("@/components/shared/ToastProvider");

const TODAY = "2026-12-14";

function makeTask(overrides) {
  return {
    id: overrides.id ?? "task-id",
    title: overrides.title ?? overrides.id ?? "Task",
    note: null,
    due_date: TODAY,
    owner: null,
    status: "open",
    done_at: null,
    contact_id: null,
    company_id: null,
    opportunity_id: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    contact: null,
    company: null,
    opportunity: null,
    ...overrides,
  };
}

function renderList(tasks, extra = {}) {
  return renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(TaskList, {
        tasks,
        ownerLabels: {},
        today: TODAY,
        timeZone: "UTC",
        canWrite: true,
        ...extra,
      }),
    ),
  );
}

function headingMarkup(label, count) {
  return new RegExp(`${label}, </span><span[^>]*class="[^"]*text-muted[^"]*"[^>]*>${count}</span>`);
}

test("tasks keep five groups in order with counts and the due-date boundary", () => {
  assert.deepEqual(TASK_GROUPS.map((group) => group.key), ["overdue", "today", "week", "later", "done"]);
  assert.deepEqual(TASK_GROUPS.map((group) => group.label), ["Overdue", "Today", "This week", "Later", "Done"]);
  assert.deepEqual(TASK_EMPTY, {
    overdue: "No overdue tasks.",
    today: "No tasks due today.",
    week: "Nothing due this week.",
    later: "No tasks later.",
    done: "No done tasks.",
  });

  const tasks = [
    makeTask({ id: "overdue", due_date: "2026-12-11" }),
    makeTask({ id: "today", due_date: "2026-12-14" }),
    makeTask({ id: "week-six", due_date: "2026-12-20" }),
    makeTask({ id: "later-seven", due_date: "2026-12-21" }),
    makeTask({ id: "done-past", due_date: "2026-12-10", status: "done", done_at: "2026-12-13T10:00:00Z" }),
  ];

  assert.equal(taskGroup(tasks[0], TODAY), "overdue");
  assert.equal(taskGroup(tasks[1], TODAY), "today");
  assert.equal(taskGroup(tasks[2], TODAY), "week");
  assert.equal(taskGroup(tasks[3], TODAY), "later");
  assert.equal(taskGroup(tasks[4], TODAY), "done");
  assert.equal(taskDueWords(tasks[0], TODAY), "3 days late");
  assert.equal(taskDueWords(makeTask({ id: "one-late", due_date: "2026-12-13" }), TODAY), "1 day late");

  const groups = groupTasks(tasks, TODAY);
  assert.deepEqual(groups.overdue.map((task) => task.id), ["overdue"]);
  assert.deepEqual(groups.today.map((task) => task.id), ["today"]);
  assert.deepEqual(groups.week.map((task) => task.id), ["week-six"]);
  assert.deepEqual(groups.later.map((task) => task.id), ["later-seven"]);
  assert.deepEqual(groups.done.map((task) => task.id), ["done-past"]);
});

test("the list renders ordered headings, muted counts, closed Done, overdue days and the actions", () => {
  const tasks = [
    makeTask({ id: "late-3", title: "Call the supplier", due_date: "2026-12-11", owner: "owner-a" }),
    makeTask({ id: "late-1", title: "Send the quote", due_date: "2026-12-13" }),
    makeTask({ id: "due-today", title: "Confirm the visit", due_date: "2026-12-14" }),
    makeTask({ id: "week-6", title: "Order the parts", due_date: "2026-12-20" }),
    makeTask({ id: "later-7", title: "Plan next month", due_date: "2026-12-21" }),
    makeTask({ id: "done-1", title: "Send the invoice", due_date: "2026-12-10", status: "done", done_at: "2026-12-13T10:00:00Z" }),
    makeTask({ id: "done-2", title: "Book the van", due_date: "2026-12-12", status: "done", done_at: "2026-12-13T09:00:00Z" }),
  ];

  const html = renderList(tasks, { doneTotal: 14, ownerLabels: { "owner-a": "Ana" } });

  const positions = ["Overdue, ", "Today, ", "This week, ", "Later, ", "Done, "].map((label) =>
    html.indexOf(label),
  );
  assert.ok(positions.every((position) => position >= 0), "every group heading is present");
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, "groups keep their order");

  assert.match(html, headingMarkup("Overdue", 2));
  assert.match(html, headingMarkup("Today", 1));
  assert.match(html, headingMarkup("This week", 1));
  assert.match(html, headingMarkup("Later", 1));
  assert.match(html, headingMarkup("Done", 14));

  const detailsTag = html.match(/<details[^>]*>/)?.[0] ?? "";
  assert.ok(detailsTag.startsWith("<details"), "Done uses a details element");
  assert.equal(/\bopen\b/.test(detailsTag), false, "Done starts closed");

  assert.ok(html.includes("3 days late"));
  assert.ok(html.includes("1 day late"));
  assert.ok(html.includes("Ana"), "the owner label stays on the row");
  assert.ok(html.includes("Complete task Call the supplier"), "the complete action keeps its accessible name");
  assert.ok(html.includes("Reopen task Send the invoice"), "the reopen action keeps its accessible name");

  const complete = taskCompletionAction(false);
  assert.equal(complete.label, "Complete task");
  assert.equal(complete.confirm?.title, "Complete this task?");
  assert.equal(complete.confirm?.confirmLabel, "Complete task");
  const reopen = taskCompletionAction(true);
  assert.equal(reopen.label, "Reopen task");
  assert.equal(reopen.confirm?.title, "Reopen this task?");
  assert.equal(reopen.confirm?.confirmLabel, "Reopen task");
});

test("an empty group shows only its own line and a group with rows shows none", () => {
  const html = renderList([
    makeTask({ id: "late-3", title: "Call the supplier", due_date: "2026-12-11" }),
  ]);

  assert.match(html, headingMarkup("Overdue", 1));
  assert.equal(html.includes(TASK_EMPTY.overdue), false, "a group with rows shows no empty line");
  for (const key of ["today", "week", "later", "done"]) {
    assert.ok(html.includes(TASK_EMPTY[key]), `the empty ${key} group shows its line`);
  }
  assert.equal(html.includes("No task is open."), false, "the old whole-list empty copy is gone");
});

test("the list shows all five empty lines when there are no tasks and Done stays closed", () => {
  const html = renderList([]);

  for (const key of ["overdue", "today", "week", "later", "done"]) {
    assert.ok(html.includes(TASK_EMPTY[key]), `the empty ${key} group shows its line`);
  }
  assert.match(html, headingMarkup("Overdue", 0));
  assert.match(html, headingMarkup("Today", 0));
  assert.match(html, headingMarkup("This week", 0));
  assert.match(html, headingMarkup("Later", 0));
  assert.match(html, headingMarkup("Done", 0));
  const detailsTag = html.match(/<details[^>]*>/)?.[0] ?? "";
  assert.equal(/\bopen\b/.test(detailsTag), false, "Done starts closed when empty");
});
