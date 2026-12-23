"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, FileText, ReceiptText, RotateCcw, StickyNote } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { useContactDeletion } from "@/components/client/contacts/useContactDeletion";
import { setContactsArchivedAction } from "@/app/(client)/bulk/actions";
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
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  const { deleted, toggleDeleted } = useContactDeletion(contact);
  const archived = Boolean(contact.archived_at) && !deleted;

  async function restoreArchived() {
    if (restoring) return;
    setRestoring(true);
    setRestoreError(null);
    const loadingId = toast.show({ type: "loading", title: "Restoring contact...", duration: null });
    try {
      const result = await setContactsArchivedAction({ ids: [contact.id], archived: false });
      if (result.error) {
        setRestoreError(result.error);
        return;
      }
      if (result.changed === 0) {
        setRestoreError("The contact could not be restored. Try again.");
        return;
      }
      toast.success("Restored to contacts.");
      router.refresh();
    } catch {
      setRestoreError("The contact could not be restored. Try again.");
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setRestoring(false);
    }
  }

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
        {archived ? (
          <Button
            size="sm"
            variant="secondary"
            icon={<RotateCcw className="size-4" aria-hidden />}
            disabled={restoring}
            isLoading={restoring}
            onClick={() => void restoreArchived()}
          >
            Restore contact
          </Button>
        ) : null}
        <Button
          size="sm"
          variant={deleted ? "secondary" : "ghost"}
          onClick={() => setConfirming(true)}
        >
          {deleted ? "Restore contact" : "Delete contact"}
        </Button>
      </div>
      {restoreError ? (
        <p role="alert" className="max-w-full text-xs wrap-anywhere text-danger">
          {restoreError}
        </p>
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
