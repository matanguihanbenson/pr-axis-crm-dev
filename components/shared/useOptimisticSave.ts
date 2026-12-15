"use client";

import { useEffect, useRef } from "react";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";

/** A fast save shows only its outcome toast; a slow one first shows its job. */
export const LOADING_TOAST_DELAY_MS = 500;

type SaveResult<T> = {
  error: string | null;
  value?: T;
};

/**
 * The one save path that moves the screen at once, names the job if it runs
 * past half a second, then lets the caller show the existing outcome toast.
 * A refusal rolls the optimistic value back before the failure toast appears.
 */
export function useOptimisticSave<T, Args = void>({
  value,
  action,
  loading,
  onSuccess,
  onError,
}: {
  value: T;
  action: (next: T, args: Args) => Promise<SaveResult<T>>;
  loading: string;
  onSuccess?: (value: T, args: Args) => void;
  onError: (error: string, args: Args, next: T) => void;
}) {
  const toast = useToast();
  const timers = useRef(new Set<number>());
  const loadingIds = useRef(new Set<string>());

  useEffect(() => {
    const activeTimers = timers.current;
    const activeIds = loadingIds.current;
    return () => {
      for (const timer of activeTimers) window.clearTimeout(timer);
      for (const id of activeIds) toast.dismiss(id);
      activeTimers.clear();
      activeIds.clear();
    };
  }, [toast]);

  return useOptimisticMutation<T, Args>({
    value,
    action: async (next, args) => {
      let loadingId: string | undefined;
      const timer = window.setTimeout(() => {
        timers.current.delete(timer);
        loadingId = toast.show({ type: "loading", title: loading, duration: null });
        if (loadingId) loadingIds.current.add(loadingId);
      }, LOADING_TOAST_DELAY_MS);
      timers.current.add(timer);

      try {
        return await action(next, args);
      } catch {
        return { error: "The change did not save. Nothing was changed. Try again." };
      } finally {
        window.clearTimeout(timer);
        timers.current.delete(timer);
        if (loadingId) {
          loadingIds.current.delete(loadingId);
          toast.dismiss(loadingId);
        }
      }
    },
    onSuccess,
    onError,
  });
}
