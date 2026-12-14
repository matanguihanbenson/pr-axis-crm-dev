"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, CircleCheck, History, ListChecks, RotateCcw, UserRound } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { formatDate } from "@/lib/utils/format";
import { Button } from "@/components/ui/Button";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";
import { setTaskDoneAction } from "@/app/(client)/tasks/actions";
import {
  TASK_EMPTY,
  TASK_GROUPS,
  TASK_TARGET_KINDS,
  groupTasks,
  taskDueWords,
  taskTarget,
  type TaskListItem,
} from "@/lib/db/tasks";
import { toastNotSaved } from "@/lib/toast";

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
  const router = useRouter();
  const toast = useToast();
  const { value: rows, isPending, mutate } = useOptimisticMutation<TaskListItem[], string>({
    value: tasks,
    action: async (_next, taskId) => {
      const result = await setTaskDoneAction(taskId, !history);
      return { error: result.error };
    },
    onError: (_message, taskId) => {
      toast.show(toastNotSaved(() => tick(taskId)));
    },
    onSuccess: () => {
      toast.success(history ? "Task reopened" : "Task done");
      router.refresh();
    },
  });

  function tick(taskId: string) {
    mutate(
      rows.filter((row) => row.id !== taskId),
      taskId,
    );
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
                  {canWrite && (
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      className="touch-target shrink-0 border border-hairline text-muted hover:text-accent"
                      aria-label={history ? `Reopen ${task.title}` : `Mark ${task.title} done`}
                      title={history ? "Reopen task" : "Mark done"}
                      disabled={isPending}
                      icon={history ? <RotateCcw aria-hidden /> : <Check aria-hidden />}
                      onClick={() => tick(task.id)}
                    />
                  )}
                  <article className="grid min-w-0 flex-1 items-center gap-x-4 gap-y-1 text-xs wrap-anywhere text-muted md:grid-cols-4">
                    <section className="md:col-span-2">
                      <h3 className="text-sm font-medium text-ink">{task.title}</h3>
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
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
