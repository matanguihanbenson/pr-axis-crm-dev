"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addNoteAction,
  removeTenantNote,
  restoreTenantNote,
} from "@/app/(admin)/admin/clients/actions";
import { StickyNote } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Input";
import type { TenantNoteWithAuthor } from "@/lib/db/notes";
import { EMPTY_NOTE_STATE, type NoteState } from "@/lib/forms/states";
import { formatRelative } from "@/lib/utils/format";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function NotesCard({ tenantId, notes }: { tenantId: string; notes: TenantNoteWithAuthor[] }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [state, formAction, pending] = useActionState<NoteState, FormData>(
    addNoteAction,
    EMPTY_NOTE_STATE,
  );
  const [confirming, setConfirming] = useState<TenantNoteWithAuthor | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const toast = useToast();

  useEffect(() => {
    if (state.notice) {
      setBody("");
      toast.show(TOAST_COPY.noteAdded());
      router.refresh();
    }
    if (state.error) toast.show(toastFailed("add the note", state.error));
  }, [state, toast, router]);

  return (
    <Card>
      <CardHeader
        title="Admin notes"
        description="Internal only. The client never sees these notes."
        info={
          <InfoPopover
            title="Admin notes"
            label="admin notes"
            body="Your own notes about this client, for you and your team only. The client never sees them. Use them for context, promises, or anything you need to remember."
          />
        }
      />
      <CardBody className="space-y-4">
        {deleteError ? (
          <p role="alert" className="text-xs text-danger">
            {deleteError}
          </p>
        ) : null}

        {notes.length === 0 ? (
          <EmptyState compact icon={StickyNote} title="No notes yet." />
        ) : (
          <ul className="space-y-3">
            {notes.map((note) => (
              <li key={note.id} className="rounded-control border border-hairline bg-bg px-3 py-2.5">
                <p className="whitespace-pre-wrap text-sm text-ink">{note.body}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-muted">
                  <span>
                    {note.author ?? "pr-axis admin"} · {formatRelative(note.created_at)}
                  </span>
                  <button
                    type="button"
                    className="text-muted underline hover:text-danger"
                    onClick={() => {
                      setDeleteError(null);
                      setConfirming(note);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <form action={formAction} className="space-y-2">
          <input type="hidden" name="tenantId" value={tenantId} />
          <Textarea
            label="Add note"
            id="noteBody"
            name="body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Context, a promise you made, something to remember."
          />
          {state.error ? (
            <p role="alert" className="text-xs text-danger">
              {state.error}
            </p>
          ) : null}
          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={pending || body.trim() === ""}>
              {pending ? "Adding" : "Add note"}
            </Button>
          </div>
        </form>
      </CardBody>

      <ConfirmDialog
        open={confirming !== null}
        title="Delete this note?"
        description="The note is removed for everyone. The action is written to the audit log."
        confirmLabel="Delete note"
        destructive
        onClose={() => setConfirming(null)}
        onConfirm={() => {
          if (!confirming) return;
          const deleted = confirming;
          startTransition(async () => {
            const result = await removeTenantNote(tenantId, deleted.id);
            if (result.error) {
              setDeleteError(result.error);
              toast.show(toastFailed("delete the note", result.error));
              return;
            }
            toast.show(
              TOAST_COPY.noteDeleted(() => {
                void restoreTenantNote(tenantId, deleted.body).then((restored) => {
                  if (restored.error) {
                    toast.show(toastFailed("restore the note", restored.error));
                    return;
                  }
                  router.refresh();
                });
              }),
            );
            router.refresh();
          });
        }}
      />
      {busy ? <span className="sr-only">Deleting note</span> : null}
    </Card>
  );
}
