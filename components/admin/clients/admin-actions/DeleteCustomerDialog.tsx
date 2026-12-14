"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteCustomerData } from "@/app/(admin)/admin/clients/actions";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

/**
 * D-312. A privacy delete needs the target named, and the staff face may not
 * list the client's customers. The staff member types the value the customer
 * gave, and the panel answers with one sentence for a miss and one toast for a
 * hit, so it never shows or describes a person.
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
  const [identity, setIdentity] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setIdentity("");
    setError(null);
    onClose();
  }

  function run() {
    startTransition(async () => {
      setError(null);
      const result = await deleteCustomerData(tenantId, identity.trim());
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("delete the customer data", result.error));
        return;
      }
      toast.show(TOAST_COPY.customerDataDeleted());
      router.refresh();
      close();
    });
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Delete a customer's data"
      description="This deletes the customer and everything about them, including their messages, appointments, and form submissions. This cannot be undone."
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={run}
            disabled={pending || identity.trim().length < 3}
          >
            {pending ? "Deleting" : "Delete customer data"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input
          label="Customer email address or phone number"
          value={identity}
          onChange={(event) => setIdentity(event.target.value)}
        />
        <p className="text-xs text-muted">
          The panel does not list or show any customer. Type the full email address or phone number
          the customer gave.
        </p>

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
