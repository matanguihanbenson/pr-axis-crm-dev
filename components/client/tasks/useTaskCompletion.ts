"use client";

import { useRouter } from "next/navigation";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { setTaskDoneAction, snoozeTaskAction } from "@/app/(client)/tasks/actions";
import type { RowActionItem } from "@/components/shared/RowActions";
import { TOAST_COPY, toastFailed, toastNotSaved } from "@/lib/toast";

type TaskCompletionRequest = { taskId: string; done: boolean };

export function taskCompletionAction(done: boolean): Pick<RowActionItem, "label" | "icon" | "confirm"> {
  return {
    label: done ? "Reopen task" : "Complete task",
    icon: done ? "restore" : "complete",
    confirm: {
      title: done ? "Reopen this task?" : "Complete this task?",
      description: done
        ? "This task will return to Open with its original due date."
        : "This task will move to Completed and leave the open task list.",
      confirmLabel: done ? "Reopen task" : "Complete task",
    },
  };
}

/**
 * The tick, shared by Tasks and Follow-ups: the row moves at once, a slow save
 * names its job, and a refusal puts the row back with a Retry.
 */
export function useTaskCompletion<T>({
  value,
  nextValue,
}: {
  value: T;
  nextValue: (current: T, request: TaskCompletionRequest) => T;
}) {
  const router = useRouter();
  const toast = useToast();
  const mutation = useOptimisticSave<T, TaskCompletionRequest>({
    value,
    loading: TOAST_COPY.taskCompleting().title,
    action: async (next, request) => {
      const result = await setTaskDoneAction(request.taskId, request.done);
      return { error: result.error, value: next };
    },
    onError: (_message, request) => {
      toast.show(toastNotSaved(() => {
        mutation.mutate(nextValue(value, request), request);
      }));
    },
    onSuccess: (_next, request) => {
      toast.show(request.done ? TOAST_COPY.taskDone() : TOAST_COPY.taskReopened());
      router.refresh();
    },
  });

  function complete(taskId: string, done: boolean) {
    const request = { taskId, done };
    mutation.mutate(nextValue(mutation.value, request), request);
  }

  return { value: mutation.value, isPending: mutation.isPending, complete };
}

/** Moves one task to tomorrow and refreshes the queue it left. */
export function useTaskSnooze() {
  const router = useRouter();
  const toast = useToast();

  return {
    async snooze(taskId: string) {
      const loading = toast.show(TOAST_COPY.taskSnoozing());
      try {
        const result = await snoozeTaskAction(taskId);
        if (result.error) {
          toast.show(toastFailed("snooze the task", result.error));
          return;
        }
        toast.show(TOAST_COPY.taskSnoozed());
        router.refresh();
      } catch {
        toast.show(
          toastFailed("snooze the task", "The task did not move. Reload the page and try again."),
        );
      } finally {
        if (loading) toast.dismiss(loading);
      }
    },
  };
}
