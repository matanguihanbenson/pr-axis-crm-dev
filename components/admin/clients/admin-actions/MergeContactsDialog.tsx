"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { getMergeInfoForAdmin, mergeContacts } from "@/app/(admin)/admin/clients/actions";
import { ContactPicker } from "@/components/admin/clients/admin-actions/ContactPicker";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import type { ContactMergeInfo, ContactPick } from "@/lib/contact-import";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { formatDate } from "@/lib/utils/format";

export function MergeContactsDialog({
  tenantId,
  open,
  onClose,
}: {
  tenantId: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [primary, setPrimary] = useState<ContactPick | null>(null);
  const [duplicate, setDuplicate] = useState<ContactPick | null>(null);
  const [info, setInfo] = useState<Record<string, ContactMergeInfo>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setPrimary(null);
    setDuplicate(null);
    setInfo({});
    setError(null);
    onClose();
  }

  function select(contact: ContactPick | null) {
    if (!contact) return;
    startTransition(async () => {
      const loaded = await getMergeInfoForAdmin(tenantId, contact.id);
      const detail = loaded.info;
      if (detail) setInfo((current) => ({ ...current, [contact.id]: detail }));
    });
  }

  function merge() {
    if (!primary || !duplicate) return;
    startTransition(async () => {
      setError(null);
      const result = await mergeContacts(tenantId, primary.id, duplicate.id);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("merge the contacts", result.error));
        return;
      }
      toast.show(TOAST_COPY.contactsMerged(duplicate.name, primary.name));
      router.refresh();
      close();
    });
  }

  const sameContact = primary && duplicate && primary.id === duplicate.id;

  return (
    <Modal
      open={open}
      onClose={close}
      title="Merge duplicate contacts"
      description="The record you keep takes the other's messages and appointments. The other is deleted and can be restored from the deleted records."
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={pending || !primary || !duplicate || Boolean(sameContact)}
            onClick={merge}
          >
            {pending ? "Merging" : "Merge contacts"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">Keep this record</p>
          <ContactPicker
            tenantId={tenantId}
            label="Primary contact"
            selected={primary}
            onSelect={(contact) => {
              setPrimary(contact);
              if (contact) select(contact);
            }}
          />
        </div>

        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">Merge this record in</p>
          <ContactPicker
            tenantId={tenantId}
            label="Duplicate contact"
            selected={duplicate}
            onSelect={(contact) => {
              setDuplicate(contact);
              if (contact) select(contact);
            }}
          />
        </div>

        {[primary, duplicate]
          .filter((contact): contact is ContactPick => Boolean(contact))
          .map((contact) => {
            const detail = info[contact.id];
            return (
              <div
                key={contact.id}
                className="rounded-control border border-hairline px-3 py-2 text-xs text-muted"
              >
                <p className="text-sm text-ink">{contact.name}</p>
                <p>{[contact.email, contact.phone].filter(Boolean).join(" · ") || "No email or phone"}</p>
                {detail ? (
                  <p>
                    {detail.contact.stage} · Created {formatDate(detail.contact.created_at)} ·{" "}
                    {detail.messages} messages · {detail.appointments} appointments
                  </p>
                ) : null}
              </div>
            );
          })}

        {sameContact ? (
          <p role="alert" className="text-xs text-danger">
            Pick two different contacts.
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

      </div>
    </Modal>
  );
}
