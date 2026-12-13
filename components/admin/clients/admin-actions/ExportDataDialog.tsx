"use client";

import { useState, useTransition } from "react";
import { prepareTenantExport } from "@/app/(admin)/admin/clients/actions";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function ExportDataDialog({
  tenantId,
  open,
  onClose,
}: {
  tenantId: string;
  open: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const [format, setFormat] = useState<"contacts" | "backup">("contacts");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setError(null);
    onClose();
  }

  function run() {
    startTransition(async () => {
      setError(null);
      const prepared = await prepareTenantExport(tenantId, format);
      if (prepared.error || !prepared.url || !prepared.filename) {
        setError(prepared.error ?? "The export could not be prepared.");
        if (prepared.error) toast.show(toastFailed("prepare the export", prepared.error));
        return;
      }
      window.location.assign(prepared.url);
      toast.show(TOAST_COPY.exportReady(prepared.filename));
      close();
    });
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Export client data"
      description="The full backup holds contacts, messages, appointments, forms, and workflow run metadata. It never includes credentials or tokens."
      width="32.5rem"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={run} disabled={pending}>
            {pending ? "Preparing" : "Download"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Select
          label="Format"
          value={format}
          onChange={(value) => setFormat(value === "backup" ? "backup" : "contacts")}
          options={[
            { value: "contacts", label: "Contacts (CSV)" },
            { value: "backup", label: "Full backup (JSON)" },
          ]}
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
