export type TaskView = "all" | "today" | "overdue" | "done";

export const TASK_VIEWS: readonly TaskView[] = ["all", "today", "overdue", "done"];

export const TASK_VIEW_LABEL: Record<TaskView, string> = {
  all: "All tasks",
  today: "Due today",
  overdue: "Overdue",
  done: "Done",
};

export type TaskOrder = "newest" | "due";

export const TASK_ORDERS: readonly TaskOrder[] = ["newest", "due"];

export const TASK_ORDER_LABEL: Record<TaskOrder, string> = {
  newest: "Newest first",
  due: "Due soonest",
};

export const TASK_VIEW_EMPTY: Record<TaskView, { title: string; how: string }> = {
  all: {
    title: "No open task.",
    how: "Add a task with the button above, and it shows here by its due day.",
  },
  today: {
    title: "Nothing is due today.",
    how: "A task shows here on its due day. Clear the filter to see every task.",
  },
  overdue: {
    title: "Nothing is overdue right now.",
    how: "A task shows here after its due day has passed. Clear the filter to see every task.",
  },
  done: {
    title: "No task is done yet.",
    how: "A task shows here after it is marked done. Clear the filter to see every task.",
  },
};

export function taskView(value: unknown): TaskView {
  return value === "today" || value === "overdue" || value === "done" ? value : "all";
}

export function taskOrder(value: unknown): TaskOrder {
  return value === "due" ? "due" : "newest";
}

export function taskViewHref({
  view,
  order,
  person,
}: {
  view?: TaskView;
  order?: TaskOrder;
  person?: string | null;
}): string {
  const search = new URLSearchParams();
  if (person) search.set("person", person);
  if (view && view !== "all") search.set("filter", view);
  if (order === "due") search.set("order", "due");
  const query = search.toString();
  return query ? `/tasks?${query}` : "/tasks";
}

/** "6 tasks are overdue." or "4 tasks are due today." */
export function taskViewCountWords(
  view: TaskView,
  count: number,
  openTotal: number,
): string {
  if (view === "overdue") {
    if (count === 0) return "Nothing is overdue right now.";
    return count === 1 ? "1 task is overdue." : `${count} tasks are overdue.`;
  }
  if (view === "today") {
    if (count === 0) return "Nothing is due today.";
    return count === 1 ? "1 task is due today." : `${count} tasks are due today.`;
  }
  if (view === "done") {
    if (count === 0) return "No task is done yet.";
    return count === 1 ? "1 task is done." : `${count} tasks are done.`;
  }
  return openTotal === 1 ? "1 open task." : `${openTotal} open tasks.`;
}
