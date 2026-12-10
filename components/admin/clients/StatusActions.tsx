"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { changeTenantStatus } from "@/app/(admin)/admin/clients/actions";
import { OpenTenantAccountButton } from "@/components/admin/clients/OpenTenantAccountButton";
import { ApproveTenantButton } from "@/components/admin/clients/onboarding/ApproveTenantButton";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import type { TenantStatus } from "@/lib/db/types";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function StatusActions({
  tenantId,
  tenantName,
  status,
}: {
  tenantId: string;
  tenantName: string;
  status: TenantStatus;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<{ status: TenantStatus; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {status === "onboarding" ? (
          <Button size="sm" variant="secondary" href={`/admin/clients/${tenantId}?tab=onboarding`}>
            Send onboarding link
          </Button>
        ) : null}

        {status === "ready_for_review" ? (
          <ApproveTenantButton
            tenantId={tenantId}
            tenantName={tenantName}
            disabled={false}
          />
        ) : null}

        <span className="inline-flex items-center gap-1.5">
          <OpenTenantAccountButton
            tenantId={tenantId}
            trigger={({ onClick, disabled }) => (
              <Button size="sm" variant="secondary" onClick={onClick} disabled={disabled}>
                Open tenant account
              </Button>
            )}
          />
          <InfoPopover
            title="Open tenant account"
            label="Open tenant account"
            align="end"
            body="Open this client's app as if you were them. Use it only to help them or fix something. Every time you open it, it is written to the audit log."
          />
        </span>

        {status === "offboarded" ? null : status === "paused" ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPending({ status: "active", label: "Resume" })}
          >
            Resume
          </Button>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPending({ status: "paused", label: "Pause" })}
          >
            Pause
          </Button>
        )}
      </div>

      {error ? (
        <p role="alert" className="max-w-sm text-right text-xs text-danger">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={pending !== null}
        title={`${pending?.label ?? "Update"} this client?`}
        description={
          pending?.status === "paused"
            ? "This pauses the client's automations. Their data is kept and you can resume them at any time."
            : "This sets the client's status to Active. Their automations run again."
        }
        confirmLabel={pending?.label ?? "Confirm"}
        destructive={false}
        onClose={() => setPending(null)}
        onConfirm={async () => {
          if (!pending) return;
          const result = await changeTenantStatus(tenantId, pending.status);
          if (result.error) {
            setError(result.error);
            toast.show(toastFailed(`${pending.label.toLowerCase()} the client`, result.error));
            return;
          }
          toast.show(
            pending.status === "paused"
              ? TOAST_COPY.clientPaused(tenantName)
              : TOAST_COPY.clientResumed(tenantName),
          );
          router.refresh();
        }}
      />
    </div>
  );
}
