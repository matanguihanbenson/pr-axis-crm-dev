"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/shared/useToast";
import { snoozeFollowUpAction } from "@/app/(client)/follow-ups/actions";

export type SnoozeKind = "invoice" | "quote" | "deal" | "task";

/**
 * One Follow-ups row that its reader can put away for 7 days. The row stays in
 * place until the server confirms, then leaves; a failed save leaves it and says why.
 */
export function SnoozeRow({
  kind,
  itemId,
  what,
  canWrite,
  children,
}: {
  kind: SnoozeKind;
  itemId: string;
  what: string;
  canWrite: boolean;
  children: React.ReactNode;
}) {
  const toast = useToast();
  const [hidden, setHidden] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function snooze() {
    setPending(true);
    setError(null);
    const loadingId = toast.show({
      type: "loading",
      title: `Saving the snooze for ${what}…`,
      duration: null,
    });
    const result = await snoozeFollowUpAction({ kind, itemId });
    if (loadingId) toast.dismiss(loadingId);
    setPending(false);
    if ("error" in result) {
      setError(result.error);
      toast.error("Not saved", result.error);
      return;
    }
    setHidden(true);
    toast.success(`Hidden for 7 days`, `This ${what} comes back on its own.`);
  }

  if (hidden) return null;

  return (
    <li className="flex min-h-11 flex-wrap items-start justify-between gap-2 px-4 py-2">
      <div className="min-w-0 flex-1">
        {children}
        {error ? (
          <p role="alert" className="mt-1 text-xs text-danger">
            {error}
          </p>
        ) : null}
      </div>
      {canWrite ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-11 text-muted hover:text-ink"
          disabled={pending}
          isLoading={pending}
          onClick={() => void snooze()}
        >
          Later
        </Button>
      ) : null}
    </li>
  );
}
