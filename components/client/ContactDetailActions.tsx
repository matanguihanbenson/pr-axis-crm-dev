"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { setContactDeletedAction } from "@/app/(client)/contacts/actions";
import type { Contact } from "@/lib/db/types";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function ContactDetailActions({ contact }: { contact: Contact }) {
  const [confirming, setConfirming] = useState(false);
  const deleted = Boolean(contact.deleted_at);
  const router = useRouter();
  const toast = useToast();

  async function setDeleted(next: boolean) {
    const formData = new FormData();
    formData.set("contactId", contact.id);
    formData.set("deleted", next ? "true" : "false");
    const result = await setContactDeletedAction(formData);
    if (result.error) throw new Error(result.error);
    router.refresh();
  }

  async function toggleDeleted() {
    try {
      await setDeleted(!deleted);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "The contact was not changed.";
      toast.show(toastFailed(deleted ? "restore the contact" : "delete the contact", detail));
      return;
    }

    if (deleted) {
      toast.success("Contact restored", `${contact.name} is back.`);
      return;
    }

    // Deleting is a soft delete, so Undo flips the same flag back.
    toast.show(
      TOAST_COPY.contactDeleted(contact.name, () => {
        void setDeleted(false).catch(() => {
          toast.show(toastFailed("restore the contact", "The contact could not be restored."));
        });
      }),
    );
  }

  return (
    <>
      <div className="flex max-w-full flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" href={`/contacts/${contact.id}/edit`}>
          Edit details
        </Button>
        <Button
          size="sm"
          variant={deleted ? "secondary" : "ghost"}
          onClick={() => setConfirming(true)}
        >
          {deleted ? "Restore contact" : "Delete contact"}
        </Button>
      </div>

      <ConfirmDialog
        open={confirming}
        title={deleted ? "Restore this contact" : "Delete this contact"}
        description={
          deleted
            ? "The contact and their full history come back immediately."
            : "The contact is hidden from your lists and the dashboard. Their history is kept and you can restore them from Contacts by choosing Show deleted."
        }
        confirmLabel={deleted ? "Restore" : "Delete"}
        destructive={!deleted}
        onConfirm={toggleDeleted}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
