import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  TASK_ORDERS,
  TASK_ORDER_LABEL,
  TASK_VIEWS,
  TASK_VIEW_EMPTY,
  TASK_VIEW_LABEL,
  taskOrder,
  taskView,
  taskViewCountWords,
  taskViewHref,
} from "@/lib/task-views";

describe("the tasks list filters", () => {
  test("keeps four views and two orders", () => {
    expect([...TASK_VIEWS]).toEqual(["all", "today", "overdue", "done"]);
    expect(TASK_VIEW_LABEL.overdue).toBe("Overdue");
    expect([...TASK_ORDERS]).toEqual(["newest", "due"]);
    expect(TASK_ORDER_LABEL.due).toBe("Due soonest");
    expect(taskView("junk")).toBe("all");
    expect(taskOrder("due")).toBe("due");
    expect(taskOrder("junk")).toBe("newest");
    for (const view of TASK_VIEWS) {
      expect(TASK_VIEW_EMPTY[view].title.length).toBeGreaterThan(0);
      expect(TASK_VIEW_EMPTY[view].how.length).toBeGreaterThan(0);
    }
  });

  test("writes the count line for the chosen view", () => {
    expect(taskViewCountWords("overdue", 6, 12)).toBe("6 tasks are overdue.");
    expect(taskViewCountWords("today", 4, 12)).toBe("4 tasks are due today.");
    expect(taskViewCountWords("overdue", 0, 12)).toBe("Nothing is overdue right now.");
    expect(taskViewCountWords("done", 1, 12)).toBe("1 task is done.");
    expect(taskViewCountWords("all", 12, 12)).toBe("12 open tasks.");
  });

  test("keeps the choices and the person in the address", () => {
    expect(taskViewHref({ view: "overdue", order: "due" })).toBe("/tasks?filter=overdue&order=due");
    expect(taskViewHref({ view: "all" })).toBe("/tasks");
    expect(taskViewHref({ view: "done", person: "abc" })).toBe("/tasks?person=abc&filter=done");
  });

  test("the page filters the one read and reuses the shared due rule", () => {
    const page = readFileSync("app/(client)/tasks/page.tsx", "utf8");
    expect(page).toContain("taskGroup(task, today)");
    expect(page).toContain("TASK_VIEWS.map");
    expect(page).toContain("TASK_ORDERS.map");
    expect(page).toContain("taskViewCountWords(");
    expect(page).toContain("TASK_VIEW_EMPTY[taskFilter]");
    expect(page.match(/listTasks\(/g)?.length).toBe(2);
    expect(page).toContain("Clear the filter");
  });
});
