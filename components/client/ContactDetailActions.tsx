"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useContactDeletion } from "@/components/client/contacts/useContactDeletion";
import type { Contact } from "@/lib/db/types";

export function ContactDetailActions({ contact }: { contact: Contact }) {
  const [confirming, setConfirming] = useState(false);
  const { deleted, toggleDeleted } = useContactDeletion(contact);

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
