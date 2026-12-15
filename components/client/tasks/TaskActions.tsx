"use client";

import { Stack } from "@astryxdesign/core/Stack";
import { RowActions } from "@/components/shared/RowActions";
import { TaskForm } from "@/components/client/tasks/TaskForm";
import { taskCompletionAction, useTaskCompletion } from "@/components/client/tasks/useTaskCompletion";
import type { TaskListItem } from "@/lib/db/tasks";

export function TaskActions({
  task,
  today,
  owners,
  canWrite,
}: {
  task: TaskListItem;
  today: string;
  owners: Array<{ id: string; label: string }>;
  canWrite: boolean;
}) {
  const { value: isDone, isPending, complete } = useTaskCompletion<boolean>({
    value: task.status === "done",
    nextValue: (_current, request) => request.done,
  });

  if (!canWrite) return null;

  return (
    <Stack as="span" direction="horizontal" gap={2} align="center">
      {canWrite ? <TaskForm today={today} owners={owners} openHref={`/tasks/${task.id}`} task={task} /> : null}
      {canWrite ? (
        <RowActions
          name={task.title}
          items={[
            {
              ...taskCompletionAction(isDone),
              disabled: isPending,
              onSelect: () => complete(task.id, !isDone),
            },
          ]}
        />
      ) : null}
    </Stack>
  );
}
