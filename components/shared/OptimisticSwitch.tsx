"use client";

import { useEffect, useState } from "react";
import { Switch } from "@astryxdesign/core/Switch";
import { Check } from "lucide-react";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";
import { toastNotSaved, type ToastInput } from "@/lib/toast";

/** How long the check sits on the thumb after a saved change. */
const SAVED_MS = 1600;

type SaveResult = { enabled: boolean; error: string | null };

function useSavedCheck() {
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), SAVED_MS);
    return () => window.clearTimeout(timer);
  }, [saved]);

  return {
    saved,
    markSaved: () => setSaved(true),
    clearSaved: () => setSaved(false),
  };
}

function SavedCheck({
  on,
  saved,
  pending,
}: {
  on: boolean;
  saved: boolean;
  pending: boolean;
}) {
  if (!saved || pending) return null;

  return (
    <span
      aria-hidden="true"
      className={
        on
          ? "pointer-events-none absolute right-0.5 top-0.5 grid size-4 place-items-center"
          : "pointer-events-none absolute left-0.75 top-0.75 grid size-3.5 place-items-center"
      }
    >
      <Check size={10} strokeWidth={3} className="text-ok" />
    </span>
  );
}

/**
 * One optimistic switch: the click moves immediately, the toast waits for the
 * server, a failure falls back and offers Retry, and a save shows a brief check.
 */
export function OptimisticSwitch({
  label,
  caption,
  value,
  save,
  successToast,
  disabled = false,
  disabledReason,
  stopPropagation = false,
}: {
  label: string;
  caption?: string;
  value: boolean;
  save: (next: boolean) => Promise<SaveResult>;
  successToast: (next: boolean) => ToastInput;
  disabled?: boolean;
  disabledReason?: string;
  stopPropagation?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const { saved, markSaved, clearSaved } = useSavedCheck();
  const toast = useToast();
  const { value: on, isPending: pending, mutate } = useOptimisticMutation<boolean>({
    value,
    action: async (next) => {
      const result = await save(next);
      return { error: result.error, value: result.enabled };
    },
    onError: (message, _args, next) => {
      setError(message);
      toast.show(toastNotSaved(() => change(next)));
    },
    onSuccess: (next) => {
      markSaved();
      toast.show(successToast(next));
    },
  });

  function change(next: boolean) {
    setError(null);
    clearSaved();
    mutate(next);
  }

  return (
    <div
      className="flex flex-col items-end gap-1"
      onClick={stopPropagation ? (event) => event.stopPropagation() : undefined}
    >
      <span className="relative inline-flex">
        <Switch
          label={label}
          isLabelHidden
          size="sm"
          value={on}
          onChange={(checked) => {
            if (!disabled) change(checked);
          }}
          isLoading={pending}
          isDisabled={disabled}
          disabledMessage={disabledReason}
        />
        <SavedCheck on={on} saved={saved} pending={pending} />
      </span>
      {caption ? <span className="text-[0.625rem] text-muted">{caption}</span> : null}
      {disabled && disabledReason ? (
        <p className="max-w-64 text-right text-[0.6875rem] text-muted">{disabledReason}</p>
      ) : null}
      {error ? (
        <p role="alert" className="max-w-64 text-right text-[0.6875rem] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
