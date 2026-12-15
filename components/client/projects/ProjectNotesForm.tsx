"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { useOptimisticMutation } from "@/components/shared/useOptimisticMutation";
import { useToast } from "@/components/shared/useToast";
import { saveProjectNotesAction } from "@/app/(client)/projects/actions";
import { toastNotSaved } from "@/lib/toast";
import { formatDateTime } from "@/lib/utils/format";

/** Notes save in place, and the last saved day comes from the project timeline. */
export function ProjectNotesForm({
  projectId,
  notes,
  lastSavedAt,
  timeZone,
}: {
  projectId: string;
  notes: string | null;
  lastSavedAt: string | null;
  timeZone: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const saved = notes ?? "";
  const [draft, setDraft] = useState(saved);
  const mutation = useOptimisticMutation<string, string>({
    value: saved,
    action: async (_next, nextNotes) => {
      const result = await saveProjectNotesAction(projectId, nextNotes);
      return { error: result.error, value: nextNotes };
    },
    onSuccess: (value) => {
      setDraft(value);
      toast.success("Notes saved");
      router.refresh();
    },
    onError: (_error, attempted) => {
      setDraft(saved);
      toast.show(toastNotSaved(() => mutation.mutate(attempted, attempted)));
    },
  });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.isPending) return;
    const clean = draft.trim();
    mutation.mutate(clean, clean);
  }

  const pending = mutation.isPending;
  const changed = draft.trim() !== saved.trim();

  return (
    <form onSubmit={submit} className="space-y-3">
      <Textarea
        label="Notes"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={4000}
        rows={4}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          {lastSavedAt ? (
            <>
              Last saved{" "}
              <time dateTime={lastSavedAt}>{formatDateTime(lastSavedAt, timeZone)}</time>
            </>
          ) : (
            "Not saved yet."
          )}
        </p>
        <Button type="submit" variant="primary" size="sm" disabled={pending || !changed}>
          {pending ? "Saving" : "Save notes"}
        </Button>
      </div>
    </form>
  );
}
