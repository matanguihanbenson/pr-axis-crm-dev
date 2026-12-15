"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { StickyNote } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { EmptyState } from "@/components/shared/EmptyState";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { updateContactAction } from "@/app/(client)/contacts/actions";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import type { ContactFormState } from "@/lib/forms/states";

const EMPTY: ContactFormState = { error: null, fields: {} };

/** The note is edited here through the contact update the app already has. */
export function ContactNoteForm({
  contactId,
  name,
  phone,
  email,
  note,
  savedLabel,
  emptySentence,
}: {
  contactId: string;
  name: string;
  phone: string;
  email: string;
  note: string;
  savedLabel: string | null;
  emptySentence: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedNote, setSavedNote] = useState(note);
  const [draft, setDraft] = useState(note);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSavedNote(note);
    setDraft(note);
  }, [note]);

  const {
    value: shownNote,
    isPending: pending,
    mutate,
  } = useOptimisticSave<string>({
    value: savedNote,
    loading: "Saving the note…",
    action: async (next) => {
      const form = new FormData();
      form.set("contactId", contactId);
      form.set("name", name);
      form.set("phone", phone);
      form.set("email", email);
      form.set("notes", next);
      const result = await updateContactAction(EMPTY, form);
      return { error: result.error, value: next };
    },
    onSuccess: (next) => {
      setSavedNote(next);
      setDraft(next);
      setOpen(false);
      setSaved(true);
      setError(null);
      toast.show(TOAST_COPY.contactUpdated(name));
      router.refresh();
    },
    onError: (detail, _args, attempted) => {
      setDraft(attempted);
      setOpen(true);
      setError(detail);
      toast.show(toastFailed("update the contact", detail));
    },
  });

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setSaved(false);
    setError(null);
    setOpen(false);
    mutate(draft);
  }

  return (
    <>
      {shownNote ? (
        <>
          <p className="mt-1 whitespace-pre-line text-sm text-ink">{shownNote}</p>
          {!pending && savedLabel ? (
            <p className="mt-1 text-xs text-muted">{savedLabel}</p>
          ) : null}
        </>
      ) : !open ? (
        <EmptyState
          compact
          icon={StickyNote}
          title={emptySentence}
          action={
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => {
                setDraft(shownNote);
                setError(null);
                setOpen(true);
              }}
            >
              Add note
            </Button>
          }
        />
      ) : null}
      {shownNote || open ? (
      <form onSubmit={save} className="mt-2">
        {open ? (
          <div className="space-y-2">
            <Textarea
              label="Note"
              value={draft}
              rows={3}
              onChange={(event) => setDraft(event.target.value)}
              error={error ?? undefined}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save note"}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setOpen(false);
                  setDraft(savedNote);
                  setError(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() => {
              setDraft(shownNote);
              setError(null);
              setOpen(true);
            }}
          >
            {savedNote ? "Edit note" : "Add note"}
          </Button>
        )}
        {saved && !open ? <p className="mt-1 text-xs text-muted">Saved.</p> : null}
      </form>
      ) : null}
    </>
  );
}
