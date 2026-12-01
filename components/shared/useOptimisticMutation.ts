"use client";

import { useOptimistic, useTransition } from "react";

type MutationResult<T> = {
  error: string | null;
  value?: T;
};

/**
 * One optimistic mutation path for the app. The screen moves immediately, the
 * server result is handed to the caller for confirmation, and a failure falls
 * back to the value the component received before the click.
 */
export function useOptimisticMutation<T, Args = void>({
  value,
  action,
  onSuccess,
  onError,
}: {
  value: T;
  action: (next: T, args: Args) => Promise<MutationResult<T>>;
  onSuccess?: (value: T, args: Args) => void;
  onError: (error: string, args: Args, next: T) => void;
}) {
  const [optimisticValue, setOptimisticValue] = useOptimistic(value);
  const [isPending, startTransition] = useTransition();

  function mutate(next: T, args: Args) {
    startTransition(async () => {
      setOptimisticValue(next);
      let result: MutationResult<T>;
      try {
        result = await action(next, args);
      } catch {
        result = {
          error: "The change did not save. Nothing was changed. Try again.",
        };
      }

      if (result.error) {
        onError(result.error, args, next);
        return;
      }

      onSuccess?.(result.value ?? next, args);
    });
  }

  return { value: optimisticValue, isPending, mutate };
}
