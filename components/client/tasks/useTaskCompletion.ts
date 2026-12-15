"use client";

import { useRouter } from "next/navigation";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";
import { setTaskDoneAction } from "@/app/(client)/tasks/actions";
import type { RowActionItem } from "@/components/shared/RowActions";
import { toastNotSaved } from "@/lib/toast";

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

export function useTaskCompletion<T>({
  value,
  nextValue,
}: {
  value: T;
  nextValue: (current: T, request: TaskCompletionRequest) => T;
}) {
  const router = useRouter();
  const toast = useToast();
  const mutation = useOptimisticMutation<T, TaskCompletionRequest>({
    value,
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
      toast.success(request.done ? "Task done" : "Task reopened");
      router.refresh();
    },
  });

  function complete(taskId: string, done: boolean) {
    const request = { taskId, done };
    mutation.mutate(nextValue(mutation.value, request), request);
  }

  return { value: mutation.value, isPending: mutation.isPending, complete };
}
