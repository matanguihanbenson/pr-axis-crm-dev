"use client";

import { RowActions } from "@/components/shared/RowActions";
import type { Contact } from "@/lib/db/types";
import { useContactDeletion } from "@/components/client/contacts/useContactDeletion";

export function ContactRowActions({
  contact,
  companyName,
}: {
  contact: Pick<Contact, "id" | "name" | "company_id" | "phone" | "email" | "deleted_at">;
  companyName?: string;
}) {
  const { deleted, toggleDeleted } = useContactDeletion(contact);

  return (
    <RowActions
      name={contact.name}
      items={[
        { label: "Open contact", icon: "view", href: `/contacts/${contact.id}` },
        contact.company_id && companyName
          ? { label: "Open company", icon: "company", href: `/companies/${contact.company_id}` }
          : null,
        contact.phone ? { label: "Call contact", icon: "phone", href: `tel:${contact.phone}` } : null,
        contact.email ? { label: "Email contact", icon: "mail", href: `mailto:${contact.email}` } : null,
        { label: "Edit contact", icon: "edit", href: `/contacts/${contact.id}/edit` },
        {
          label: deleted ? "Restore contact" : "Delete contact",
          icon: deleted ? "restore" : "delete",
          destructive: !deleted,
          confirm: {
            title: deleted ? "Restore this contact" : "Delete this contact",
            description: deleted
              ? "The contact and their full history come back immediately."
              : "The contact is hidden from your lists and the dashboard. Their history is kept and you can restore them from Contacts by choosing Show deleted.",
            confirmLabel: deleted ? "Restore" : "Delete",
          },
          onSelect: toggleDeleted,
        },
      ]}
    />
  );
}
