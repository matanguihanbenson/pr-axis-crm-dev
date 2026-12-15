"use client";

import { RowActions } from "@/components/shared/RowActions";
import type { Contact } from "@/lib/db/types";
import {
  bulkConfirmSentence,
  bulkPressLabel,
} from "@/lib/bulk";

export function ContactRowActions({
  contact,
  companyName,
  onArchive,
  onRemove,
  onRestore,
}: {
  contact: Pick<Contact, "id" | "name" | "company_id" | "phone" | "email" | "deleted_at" | "archived_at">;
  companyName?: string;
  onArchive: () => Promise<void>;
  onRemove: () => Promise<void>;
  onRestore: () => Promise<void>;
}) {
  const deleted = Boolean(contact.deleted_at);
  const archived = Boolean(contact.archived_at) && !deleted;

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
        ...(deleted
          ? [
              {
                label: "Restore contact",
                icon: "restore" as const,
                confirm: {
                  title: "Restore this contact",
                  description: "The contact and their full history come back immediately.",
                  confirmLabel: "Restore",
                },
                onSelect: onRestore,
              },
            ]
          : archived
            ? [
                {
                  label: "Restore contact",
                  icon: "restore" as const,
                  confirm: {
                    title: "Restore this contact",
                    description: "The contact comes back to your lists.",
                    confirmLabel: "Restore",
                  },
                  onSelect: onRestore,
                },
              ]
            : [
                {
                  label: "Archive",
                  icon: "archive" as const,
                  confirm: {
                    title: bulkPressLabel("archive", "contact", 1),
                    description: bulkConfirmSentence("archive", "contact", 1),
                    confirmLabel: bulkPressLabel("archive", "contact", 1),
                  },
                  onSelect: onArchive,
                },
                {
                  label: "Remove",
                  icon: "delete" as const,
                  destructive: true,
                  confirm: {
                    title: bulkPressLabel("remove", "contact", 1),
                    description: bulkConfirmSentence("remove", "contact", 1),
                    confirmLabel: bulkPressLabel("remove", "contact", 1),
                  },
                  onSelect: onRemove,
                },
              ]),
      ]}
    />
  );
}
