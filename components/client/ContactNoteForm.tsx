"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/shared/useToast";
import { updateContactAction } from "@/app/(client)/contacts/actions";
import { TOAST_COPY } from "@/lib/toast";
import type { ContactFormState } from "@/lib/forms/states";

const EMPTY: ContactFormState = { error: null, fields: {} };

/** The note is edited here through the contact update the app already has. */
export function ContactNoteForm({
  contactId,
  name,
  phone,
  email,
  note,
}: {
  contactId: string;
  name: string;
  phone: string;
  email: string;
  note: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(updateContactAction, EMPTY);
  const [saved, setSaved] = useState(false);
  const wasPending = useRef(false);
  const toast = useToast();
  const router = useRouter();

  useEffect(() => {
    if (wasPending.current && !pending && !state.error) {
      setSaved(true);
      setOpen(false);
      toast.show(TOAST_COPY.contactUpdated(name));
      router.refresh();
    }
    wasPending.current = pending;
  }, [pending, state.error, name, toast, router]);

  return (
    <form action={formAction} className="mt-2">
      <input type="hidden" name="contactId" value={contactId} />
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="phone" value={phone} />
      <input type="hidden" name="email" value={email} />
      {open ? (
        <div className="space-y-2">
          <Textarea
            label="Note"
            name="notes"
            rows={3}
            defaultValue={note}
            error={state.error ?? undefined}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save note"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          {note ? "Edit note" : "Add note"}
        </Button>
      )}
      {saved && !open ? <p className="mt-1 text-xs text-muted">Saved.</p> : null}
    </form>
  );
}
