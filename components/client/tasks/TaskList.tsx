"use client";

import Link from "next/link";
import { CalendarDays, CircleCheck, History, ListChecks, UserRound } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { RowActions } from "@/components/shared/RowActions";
import { formatDate } from "@/lib/utils/format";
import { taskCompletionAction, useTaskCompletion } from "@/components/client/tasks/useTaskCompletion";
import {
  TASK_EMPTY,
  TASK_GROUPS,
  TASK_TARGET_KINDS,
  groupTasks,
  taskDueWords,
  taskTarget,
  type TaskListItem,
} from "@/lib/db/tasks";

export function TaskList({
  tasks,
  ownerLabels,
  today,
  timeZone,
  history,
  canWrite,
}: {
  tasks: TaskListItem[];
  ownerLabels: Record<string, string>;
  today: string;
  timeZone: string;
  history: boolean;
  canWrite: boolean;
}) {
  const { value: rows, isPending, complete } = useTaskCompletion<TaskListItem[]>({
    value: tasks,
    nextValue: (current, request) => current.filter((row) => row.id !== request.taskId),
  });

  function tick(taskId: string) {
    complete(taskId, !history);
  }

  if (!rows.length) {
    return (
      <EmptyState
        headingLevel={2}
        icon={history ? History : ListChecks}
        title={history ? "No completed tasks" : TASK_EMPTY.all}
        description={history ? "Completed tasks will appear here, newest first." : "Completed tasks are in History."}
      />
    );
  }

  const completedAt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone });
  const groups = groupTasks(rows, today);
  const sections = history
    ? [{ key: "done", label: "Completed tasks", items: rows }]
    : TASK_GROUPS.map((group) => ({ ...group, items: groups[group.key] }));

  return (
    <>
      {sections.map(({ key, label, items }) => items.length > 0 && (
        <section key={key} aria-labelledby={`tasks-${key}`}>
          <h2
            id={`tasks-${key}`}
            className={`flex items-center gap-2 border-b border-hairline bg-raised px-4 py-2 text-xs font-semibold ${key === "overdue" ? "text-danger" : "text-ink"}`}
          >
            {history ? <CircleCheck className="size-4 text-success" aria-hidden /> : <CalendarDays className="size-4" aria-hidden />}
            {label}
          </h2>
          <ul className="divide-y divide-hairline">
            {items.map((task) => {
              const target = taskTarget(task);
              const due = formatDate(task.due_date, "UTC");
              return (
                <li key={task.id} className="flex items-center gap-3 px-4 py-3 hover:bg-raised">
                  <article className="grid min-w-0 flex-1 items-center gap-x-4 gap-y-1 text-xs wrap-anywhere text-muted md:grid-cols-4">
                    <section className="md:col-span-2">
                      <h3 className="text-sm font-medium text-ink">
                        <Link href={`/tasks/${task.id}`} className="underline-offset-2 hover:text-accent hover:underline">
                          {task.title}
                        </Link>
                      </h3>
                      {task.note && <p className="mt-0.5 whitespace-pre-line">{task.note}</p>}
                      {target && (
                        <Link href={target.href} className="text-accent hover:underline">
                          {TASK_TARGET_KINDS[target.kind]} · {target.label}
                        </Link>
                      )}
                    </section>
                    <p className="flex items-center gap-1.5">
                      <UserRound className="size-3.5 shrink-0" aria-hidden />
                      {task.owner ? (ownerLabels[task.owner] ?? "Owner unavailable") : "No owner"}
                    </p>
                    <p className="tabular-nums md:text-right">
                      {history && task.done_at && (
                        <time className="block font-medium text-ink" dateTime={task.done_at}>
                          {completedAt.format(new Date(task.done_at))}
                        </time>
                      )}
                      <time dateTime={task.due_date} title={due} className={key === "overdue" ? "text-danger" : history ? "" : "font-medium text-ink"}>
                        {history ? `Due ${due}` : taskDueWords(task, today)}
                      </time>
                    </p>
                  </article>
                  <RowActions
                    name={task.title}
                    items={[
                      { label: "Open task", icon: "open", href: `/tasks/${task.id}` },
                      canWrite && {
                        ...taskCompletionAction(history),
                        disabled: isPending,
                        onSelect: () => tick(task.id),
                      },
                    ]}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
