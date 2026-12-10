"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { approveClient } from "@/app/(admin)/admin/clients/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

/** The one Approve control, used in the page header and in the Review card. */
export function ApproveTenantButton({
  tenantId,
  tenantName,
  disabled,
}: {
  tenantId: string;
  tenantName: string;
  disabled: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  return (
    <>
      <Button size="sm" variant="primary" disabled={disabled} onClick={() => setOpen(true)}>
        Approve {tenantName}
      </Button>
      {error ? (
        <p role="alert" className="max-w-sm text-right text-xs text-danger">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={open}
        title={`Approve ${tenantName}?`}
        description="This makes them Active and sends them their login invite."
        confirmLabel="Approve"
        destructive={false}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          const result = await approveClient(tenantId);
          if (result.error) {
            setError(result.error);
            toast.show(toastFailed("approve the client", result.error));
            return;
          }
          toast.show(TOAST_COPY.clientApproved(tenantName));
          router.refresh();
        }}
      />
    </>
  );
}
