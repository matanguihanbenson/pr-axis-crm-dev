"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { openTenantAccount } from "@/app/(admin)/admin/clients/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Input } from "@/components/ui/Input";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

/**
 * Every way into a tenant account goes through this one dialog, because §4.1.7
 * requires the reason, and the server refuses a call without it. Call sites
 * pass their own trigger so a menu item and a header button share the flow.
 */
export function OpenTenantAccountButton({
  tenantId,
  disabled = false,
  trigger,
}: {
  tenantId: string;
  disabled?: boolean;
  trigger: (props: { onClick: () => void; disabled: boolean }) => ReactNode;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setError(null);
    setReason("");
  }

  async function submit() {
    setError(null);
    const result = await openTenantAccount(tenantId, reason);
    if (result.error) {
      setError(result.error);
      toast.show(toastFailed("open the tenant account", result.error));
      return;
    }
    toast.show(TOAST_COPY.tenantAccountOpened());
    if (result.url) window.open(result.url, "_blank", "noopener,noreferrer");
    close();
    router.refresh();
  }

  return (
    <>
      {trigger({ onClick: () => setOpen(true), disabled })}

      <ConfirmDialog
        open={open}
        title="Open the client's app"
        description="The reason is recorded in the audit log."
        confirmLabel="Open tenant account"
        destructive={false}
        confirmDisabled={reason.trim().length === 0}
        onClose={close}
        onConfirm={submit}
      >
        <Input
          label="Reason"
          placeholder="Client reported the booking page is blank"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {error ? (
          <p role="alert" className="mt-3 text-xs text-danger">
            {error}
          </p>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
