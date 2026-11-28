"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { duplicateSetup } from "@/app/(admin)/admin/clients/actions";
import { Modal } from "@/components/shared/Modal";
import { CopyButton } from "@/components/shared/CopyButton";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

type Created = { tenantId: string; link: string; code: string };

export function DuplicateSetupDialog({
  tenantId,
  businessName,
  open,
  onClose,
}: {
  tenantId: string;
  businessName: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [created, setCreated] = useState<Created | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setCreated(null);
    setError(null);
    onClose();
  }

  function run() {
    startTransition(async () => {
      setError(null);
      const result = await duplicateSetup(tenantId);
      if (result.error || !result.tenantId || !result.link || !result.code) {
        setError(result.error ?? "The setup was not duplicated.");
        if (result.error) toast.show(toastFailed("duplicate the setup", result.error));
        return;
      }
      const nextId = result.tenantId;
      setCreated({ tenantId: nextId, link: result.link, code: result.code });
      toast.show(
        TOAST_COPY.setupDuplicated(businessName, () => router.push(`/admin/clients/${nextId}`)),
      );
      router.refresh();
    });
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Duplicate the setup"
      description={`Create a new tenant with ${businessName}'s setup? The new tenant will have the same modules, message copy, business hours, and theme. No contacts, messages, or credentials are copied. The new tenant will go through onboarding.`}
      footer={
        created ? (
          <>
            <Button variant="ghost" onClick={close}>
              Close
            </Button>
            <Button variant="primary" onClick={() => router.push(`/admin/clients/${created.tenantId}`)}>
              Open the new client
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={run} disabled={pending}>
              {pending ? "Creating" : "Create the new tenant"}
            </Button>
          </>
        )
      }
    >
      {created ? (
        <div className="space-y-3">
          <p className="text-sm text-ink">The new tenant is ready. Send them the onboarding link.</p>
          <div className="space-y-2 rounded-control border border-hairline px-3 py-2">
            <p className="text-xs text-muted">Onboarding link</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="break-all text-sm text-ink">{created.link}</p>
              <CopyButton value={created.link} />
            </div>
            <p className="text-xs text-muted">Access code</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-sm text-ink">{created.code}</p>
              <CopyButton value={created.code} />
            </div>
          </div>
        </div>
      ) : error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : (
        <p className="text-sm text-muted">
          The new tenant starts in onboarding with no contacts, messages, or credentials.
        </p>
      )}
    </Modal>
  );
}
