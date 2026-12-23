"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronDown, CircleCheck, UserRound } from "lucide-react";
import { RowActions } from "@/components/shared/RowActions";
import { LogTimeDialog } from "@/components/client/time/LogTimeDialog";
import { TaskTimerControl } from "@/components/client/tasks/TaskTimerControl";
import { useTaskTimer } from "@/components/client/tasks/useTaskTimer";
import { formatDate } from "@/lib/utils/format";
import { taskCompletionAction, useTaskCompletion } from "@/components/client/tasks/useTaskCompletion";
import { TIME_COPY, type RunningTimer } from "@/lib/time-entries";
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

export function TaskList({
  tasks,
  ownerLabels,
  today,
  timeZone,
  canWrite,
  doneTotal,
  runningTimer = null,
  canTrackTime = false,
}: {
  tasks: TaskListItem[];
  ownerLabels: Record<string, string>;
  today: string;
  timeZone: string;
  canWrite: boolean;
  doneTotal?: number;
  runningTimer?: RunningTimer | null;
  canTrackTime?: boolean;
}) {
  const timer = useTaskTimer(runningTimer);
  const [logTask, setLogTask] = useState<{ id: string; title: string; projectId: string | null } | null>(null);
  const showTime = canTrackTime && canWrite;
  const { value: rows, isPending, complete } = useTaskCompletion<TaskListItem[]>({
    value: tasks,
    nextValue: (current, request) => current.filter((row) => row.id !== request.taskId),
  });

  const completedAt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone });
  const groups = groupTasks(rows, today);

  function tick(taskId: string, done: boolean) {
    complete(taskId, !done);
  }

  function renderItems(items: TaskListItem[], key: TaskGroupKey) {
    return (
      <ul className="divide-y divide-hairline">
        {items.map((task) => {
          const target = taskTarget(task);
          const done = task.status === "done";
          const due = formatDate(task.due_date, "UTC");
          return (
            <li key={task.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-raised">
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
                  {done && task.done_at && (
                    <time className="block font-medium text-ink" dateTime={task.done_at}>
                      {completedAt.format(new Date(task.done_at))}
                    </time>
                  )}
                  <time
                    dateTime={task.due_date}
                    title={due}
                    className={key === "overdue" ? "text-danger" : done ? "" : "font-medium text-ink"}
                  >
                    {done ? `Due ${due}` : taskDueWords(task, today)}
                  </time>
                </p>
              </article>
              <RowActions
                name={task.title}
                items={[
                  { label: "Open task", icon: "open", href: `/tasks/${task.id}` },
                  canWrite && {
                    ...taskCompletionAction(done),
                    disabled: isPending,
                    onSelect: () => tick(task.id, done),
                  },
                  showTime && {
                    label: "Timer",
                    icon: "clock",
                    control: (
                      <TaskTimerControl
                        taskId={task.id}
                        taskTitle={task.title}
                        running={timer.running}
                        pendingTaskId={timer.pendingTaskId}
                        stopping={timer.stopping}
                        onStart={timer.start}
                        onStop={timer.stop}
                      />
                    ),
                  },
                  showTime && {
                    label: TIME_COPY.logTime,
                    icon: "clock",
                    onSelect: () =>
                      setLogTask({ id: task.id, title: task.title, projectId: task.project_id }),
                  },
                ]}
              />
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      {TASK_GROUPS.map(({ key, label }) => {
        const items = groups[key];
        const count = key === "done" ? Math.max(doneTotal ?? 0, items.length) : items.length;
        const headingId = `tasks-${key}`;
        const heading = (
          <>
            <span className={key === "overdue" ? "text-danger" : "text-ink"}>{`${label}, `}</span>
            <span className="font-normal tabular-nums text-muted">{count}</span>
          </>
        );
        return (
          <section key={key} aria-labelledby={headingId}>
            {key === "done" ? (
              <details className="group">
                <summary className="touch-target flex cursor-pointer list-none items-center justify-between gap-2 border-b border-hairline bg-raised px-4 py-2 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2 text-xs font-semibold">
                    <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />
                    <h2 id={headingId} className="text-xs font-semibold">
                      {heading}
                    </h2>
                  </span>
                  <ChevronDown
                    aria-hidden
                    className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"
                  />
                </summary>
                {items.length > 0 ? (
                  renderItems(items, key)
                ) : (
                  <p className="px-4 py-3 text-sm text-muted">{TASK_EMPTY.done}</p>
                )}
              </details>
            ) : (
              <>
                <h2
                  id={headingId}
                  className="flex items-center gap-2 border-b border-hairline bg-raised px-4 py-2 text-xs font-semibold"
                >
                  <CalendarDays className="size-4 shrink-0 text-muted" aria-hidden />
                  {heading}
                </h2>
                {items.length > 0 ? (
                  renderItems(items, key)
                ) : (
                  <p className="px-4 py-3 text-sm text-muted">{TASK_EMPTY[key]}</p>
                )}
              </>
            )}
          </section>
        );
      })}
      {showTime ? timer.confirmDialog : null}
      {showTime ? (
        <LogTimeDialog
          open={logTask !== null}
          onClose={() => setLogTask(null)}
          projectId={logTask?.projectId ?? null}
          taskId={logTask?.id ?? null}
          today={today}
        />
      ) : null}
    </>
  );
}
