"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveMessageCopyAction } from "@/app/(admin)/admin/clients/actions";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import type { MessageCopyKey } from "@/lib/db/onboarding";

/**
 * The message an automation sends, as the client wrote it in onboarding. It
 * also edits here, because the admin is the one who can fix it during review.
 */
export function MessageCopy({
  tenantId,
  copyKey,
  copy,
}: {
  tenantId: string;
  copyKey: MessageCopyKey;
  copy: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(copy);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="mt-1 max-w-md rounded-control border border-hairline bg-raised/50 px-3 py-2">
      {editing ? (
        <div className="space-y-2">
          <Textarea
            label="Message copy"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={1600}
          />
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setDraft(copy);
                setEditing(false);
                setError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={pending}
              onClick={() => {
                setError(null);
                startTransition(async () => {
                  const result = await saveMessageCopyAction(tenantId, copyKey, draft);
                  if (result.error) {
                    setError(result.error);
                    return;
                  }
                  setEditing(false);
                  router.refresh();
                });
              }}
            >
              {pending ? "Saving..." : "Save copy"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 flex-1 whitespace-pre-wrap text-xs text-muted">{copy}</p>
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            Edit
          </Button>
        </div>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
