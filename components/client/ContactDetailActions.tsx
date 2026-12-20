"use client";

import { useState } from "react";
import { CalendarPlus, FileText, ReceiptText, StickyNote } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useContactDeletion } from "@/components/client/contacts/useContactDeletion";
import type { Contact } from "@/lib/db/types";

export function ContactDetailActions({
  contact,
  hasQuotes = false,
  hasCalendar = false,
}: {
  contact: Contact;
  hasQuotes?: boolean;
  hasCalendar?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const { deleted, toggleDeleted } = useContactDeletion(contact);

  return (
    <>
      <div className="flex max-w-full flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" href={`/contacts/${contact.id}/edit`}>
          Edit details
        </Button>
        {hasQuotes ? (
          <Button size="sm" variant="secondary" href="/quotes/new" icon={<FileText className="size-4" aria-hidden />}>
            New quote
          </Button>
        ) : null}
        {hasQuotes ? (
          <Button
            size="sm"
            variant="secondary"
            href="/quotes?status=accepted"
            icon={<ReceiptText className="size-4" aria-hidden />}
          >
            New invoice
          </Button>
        ) : null}
        {hasCalendar ? (
          <Button
            size="sm"
            variant="secondary"
            href="/calendar?new=1"
            icon={<CalendarPlus className="size-4" aria-hidden />}
          >
            Book a visit
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="secondary"
          href="#contact-note"
          icon={<StickyNote className="size-4" aria-hidden />}
        >
          Log a note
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
