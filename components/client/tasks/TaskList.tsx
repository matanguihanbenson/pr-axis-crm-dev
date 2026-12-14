"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/Card";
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
  type TaskGroupKey,
  type TaskListItem,
} from "@/lib/db/tasks";
import { toastNotSaved } from "@/lib/toast";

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
    <Card className="divide-y divide-hairline overflow-hidden">
      {TASK_GROUPS.map((group) => {
        const key: TaskGroupKey = group.key;
        const groupRows = groups[key];
        return (
          <section key={key} aria-labelledby={`tasks-${key}`}>
            <h2
              id={`tasks-${key}`}
              className="border-b border-hairline bg-raised px-4 py-2 text-sm font-semibold text-ink"
            >
              {group.label}
            </h2>
            {groupRows.length === 0 ? (
              <p className="px-4 py-2 text-sm text-muted">{TASK_EMPTY[key]}</p>
            ) : (
              <ul>
                {groupRows.map((task) => {
                  const target = taskTarget(task);
                  const overdue = key === "overdue";
                  return (
                    <li
                      key={task.id}
                      className="flex items-center gap-3 border-b border-hairline px-4 py-2 wrap-anywhere last:border-b-0"
                    >
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        className="touch-target shrink-0 border border-hairline text-muted hover:text-accent"
                        aria-label={`Mark ${task.title} done`}
                        disabled={isPending}
                        icon={<Check className="size-4" aria-hidden />}
                        onClick={() => tick(task.id)}
                      />
                      <div className="min-w-0 flex-1 sm:grid sm:grid-cols-3 sm:items-center sm:gap-x-4">
                        <p className="text-sm font-medium text-ink sm:col-span-2">{task.title}</p>
                        {task.note ? (
                          <p className="mt-0.5 text-xs text-muted sm:col-span-2 sm:col-start-1 sm:row-start-2">{task.note}</p>
                        ) : null}
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted sm:col-span-2 sm:col-start-1 sm:row-start-3">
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
                          <span>
                            {task.owner ? (ownerLabels[task.owner] ?? "Unassigned") : "No owner"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-medium tabular-nums sm:col-start-3 sm:row-span-3 sm:row-start-1 sm:mt-0 sm:text-right">
                          <span className={overdue ? "text-danger" : "text-ink"}>
                            {taskDueWords(task, today)}
                          </span>
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </Card>
  );
}
