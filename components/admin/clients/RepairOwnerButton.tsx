"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { repairClientOwner } from "@/app/(admin)/admin/clients/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

/** Shown only when the tenant is active and has no owner membership. */
export function RepairOwnerButton({
  tenantId,
  tenantName,
}: {
  tenantId: string;
  tenantName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={() => setOpen(true)}>
        {busy ? "Repairing..." : "Repair owner account"}
      </Button>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={open}
        title={`Repair the owner account for ${tenantName}?`}
        description="This links the owner email on file to an owner login, creating one if that email has none. It never creates a second owner."
        confirmLabel="Repair"
        destructive={false}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          setError(null);
          const result = await repairClientOwner(tenantId);
          setBusy(false);
          if (result.error) {
            setError(result.error);
            toast.show(toastFailed("repair the owner account", result.error));
            return;
          }
          toast.show(TOAST_COPY.ownerRepaired(tenantName));
          router.refresh();
        }}
      />
    </>
  );
}
