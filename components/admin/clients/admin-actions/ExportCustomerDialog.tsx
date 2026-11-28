"use client";

import { useState, useTransition } from "react";
import { prepareCustomerExport } from "@/app/(admin)/admin/clients/actions";
import { ContactPicker } from "@/components/admin/clients/admin-actions/ContactPicker";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import type { ContactPick } from "@/lib/contact-import";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function ExportCustomerDialog({
  tenantId,
  open,
  onClose,
}: {
  tenantId: string;
  open: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const [contact, setContact] = useState<ContactPick | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setContact(null);
    setError(null);
    onClose();
  }

  function run() {
    if (!contact) return;
    startTransition(async () => {
      setError(null);
      const prepared = await prepareCustomerExport(tenantId, contact.id);
      if (prepared.error || !prepared.url) {
        setError(prepared.error ?? "The export could not be prepared.");
        if (prepared.error) toast.show(toastFailed("prepare the export", prepared.error));
        return;
      }
      window.location.assign(prepared.url);
      toast.show(TOAST_COPY.customerDataExported(contact.name));
      close();
    });
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Export a customer's data"
      description="The file holds the contact, their messages, their appointments, and their form submissions."
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={run} disabled={pending || !contact}>
            {pending ? "Preparing" : "Export customer data"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ContactPicker
          tenantId={tenantId}
          label="Contact"
          selected={contact}
          onSelect={setContact}
        />

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

      </div>
    </Modal>
  );
}
