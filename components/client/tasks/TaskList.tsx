"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";
import { setTaskDoneAction } from "@/app/(client)/tasks/actions";
import {
  TASK_EMPTY,
  TASK_GROUPS,
  TASK_TARGET_KINDS,
  groupTasks,
  taskCountWords,
  taskDueWords,
  taskGroup,
  taskTarget,
  type TaskGroupKey,
  type TaskListItem,
} from "@/lib/db/tasks";
import { toastNotSaved } from "@/lib/toast";

/**
 * The open tasks in four groups: Overdue, Today, Later this week (the next six
 * days) and Later. A tick moves a row out at once and the counts follow; the
 * toast and the saved order wait for the server, and a refusal puts the row
 * back with a Retry.
 */
export function TaskList({
  tasks,
  ownerLabels,
  today,
}: {
  tasks: TaskListItem[];
  ownerLabels: Record<string, string>;
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const { value: rows, isPending, mutate } = useOptimisticMutation<TaskListItem[], string>({
    value: tasks,
    action: async (_next, taskId) => {
      const result = await setTaskDoneAction(taskId, true);
      return { error: result.error };
    },
    onError: (_message, taskId) => {
      toast.show(toastNotSaved(() => tick(taskId)));
    },
    onSuccess: () => {
      toast.success("Task done");
      router.refresh();
    },
  });

  function tick(taskId: string) {
    mutate(
      rows.filter((row) => row.id !== taskId),
      taskId,
    );
  }

  if (rows.length === 0) {
    return <p className="text-sm text-muted">{TASK_EMPTY.all}</p>;
  }

  const groups = groupTasks(rows, today);

  return (
    <div className="space-y-6">
      {TASK_GROUPS.map((group) => {
        const key: TaskGroupKey = group.key;
        const groupRows = groups[key];
        return (
          <section key={key} aria-labelledby={`tasks-${key}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-hairline pb-1">
              <h2 id={`tasks-${key}`} className="text-sm font-medium text-ink">
                {group.label}
              </h2>
              <p className="text-xs tabular-nums text-muted">
                {taskCountWords(key, groupRows.length)}
              </p>
            </div>
            {groupRows.length === 0 ? (
              <p className="py-3 text-sm text-muted">{TASK_EMPTY[key]}</p>
            ) : (
              <ul>
                {groupRows.map((task) => {
                  const target = taskTarget(task);
                  const overdue = taskGroup(task, today) === "overdue";
                  return (
                    <li
                      key={task.id}
                      className="flex items-start gap-3 border-b border-hairline py-3 last:border-b-0"
                    >
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        className="touch-target mt-0.5 shrink-0 border border-hairline text-muted hover:text-accent"
                        aria-label={`Mark ${task.title} done`}
                        disabled={isPending}
                        icon={<Check className="size-4" aria-hidden />}
                        onClick={() => tick(task.id)}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm break-words text-ink">{task.title}</p>
                        {task.note ? (
                          <p className="mt-0.5 text-xs break-words text-muted">{task.note}</p>
                        ) : null}
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                          {target ? (
                            <Link
                              href={target.href}
                              className="min-w-0 text-accent underline-offset-2 hover:underline"
                            >
                              {target.label}
                              <span className="text-muted"> · {TASK_TARGET_KINDS[target.kind]}</span>
                            </Link>
                          ) : (
                            <span>No link</span>
                          )}
                          <span className={overdue ? "text-danger" : undefined}>
                            {taskDueWords(task, today)}
                          </span>
                          <span>
                            {task.owner ? (ownerLabels[task.owner] ?? "Unassigned") : "No owner"}
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
