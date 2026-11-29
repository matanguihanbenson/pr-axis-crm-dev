"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ContactForm } from "@/components/client/ContactForm";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { setContactDeletedAction } from "@/app/(client)/contacts/actions";
import type { Contact, PipelineStage } from "@/lib/db/types";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function ContactDetailActions({
  contact,
  stages,
}: {
  contact: Contact;
  stages: PipelineStage[];
}) {
  const [editing, setEditing] = useState(false);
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
      <div className="mb-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setEditing(!editing)}>
          {editing ? "Close editor" : "Edit details"}
        </Button>
        <Button variant={deleted ? "secondary" : "danger"} onClick={() => setConfirming(true)}>
          {deleted ? "Restore contact" : "Delete contact"}
        </Button>
      </div>

      {editing ? (
        <Card className="mb-4">
          <CardHeader
            title="Contact details"
            description="Changes are saved to this contact only."
          />
          <CardBody className="border-t border-hairline pt-4">
            <ContactForm
              stages={stages}
              contact={contact}
              mode="edit"
              onCancel={() => setEditing(false)}
            />
          </CardBody>
        </Card>
      ) : null}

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
