"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteCustomerData } from "@/app/(admin)/admin/clients/actions";
import { ContactPicker } from "@/components/admin/clients/admin-actions/ContactPicker";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { ContactPick } from "@/lib/contact-import";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

/**
 * A privacy delete is a hard delete, so the dialog states that and asks for
 * the contact's name before it can run.
 */
export function DeleteCustomerDialog({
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
  const [contact, setContact] = useState<ContactPick | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setContact(null);
    setTyped("");
    setError(null);
    onClose();
  }

  function run() {
    if (!contact) return;
    startTransition(async () => {
      setError(null);
      const result = await deleteCustomerData(tenantId, contact.id, typed);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("delete the customer data", result.error));
        return;
      }
      toast.show(TOAST_COPY.customerDataDeleted(contact.name));
      router.refresh();
      close();
    });
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Delete a customer's data"
      description="This deletes the contact and everything about them, including their messages, appointments, and form submissions. This cannot be undone."
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={run}
            disabled={pending || !contact || typed.trim() !== contact.name}
          >
            {pending ? "Deleting" : "Delete customer data"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ContactPicker
          tenantId={tenantId}
          label="Contact"
          selected={contact}
          onSelect={(next) => {
            setContact(next);
            setTyped("");
          }}
        />

        {contact ? (
          <Input
            label={`Type ${contact.name} to confirm`}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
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
