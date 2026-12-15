"use client";

import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { setContactDeletedAction } from "@/app/(client)/contacts/actions";
import type { Contact } from "@/lib/db/types";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function useContactDeletion(contact: Pick<Contact, "id" | "name" | "deleted_at">) {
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

    toast.show(
      TOAST_COPY.contactDeleted(contact.name, () => {
        void setDeleted(false).catch(() => {
          toast.show(toastFailed("restore the contact", "The contact could not be restored."));
        });
      }),
    );
  }

  return { deleted, toggleDeleted };
}
