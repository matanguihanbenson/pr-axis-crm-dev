"use client";

import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { changeTenantStatus } from "@/app/(admin)/admin/clients/actions";
import { OpenTenantAccountButton } from "@/components/admin/clients/OpenTenantAccountButton";
import { RowActions } from "@/components/shared/RowActions";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/shared/useToast";
import type { TenantStatus } from "@/lib/db/types";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function ClientRowActions({
  tenantId,
  name,
  status,
  tab,
}: {
  tenantId: string;
  name: string;
  status: TenantStatus;
  tab: "clients" | "offboarded";
}) {
  const router = useRouter();
  const toast = useToast();

  async function setStatus(next: TenantStatus, action: string) {
    const result = await changeTenantStatus(tenantId, next);
    if (result.error) {
      toast.show(toastFailed(`${action.toLowerCase()} the client`, result.error));
      return;
    }
    toast.show(
      next === "offboarded"
        ? TOAST_COPY.clientOffboarded(name)
        : status === "offboarded"
          ? TOAST_COPY.clientRestored(name)
          : next === "paused"
            ? TOAST_COPY.clientPaused(name)
            : TOAST_COPY.clientResumed(name),
    );
    router.refresh();
  }

  const statusAction = tab === "offboarded"
    ? {
        label: "Restore client",
        icon: "restore" as const,
        confirm: {
          title: `Restore ${name}?`,
          description: "This sets the client's status to Active and moves them back to the Clients tab.",
          confirmLabel: "Restore client",
        },
        onSelect: () => setStatus("active", "Restore"),
      }
    : {
        label: status === "paused" ? "Resume client" : "Pause client",
        icon: status === "paused" ? "restore" as const : "pause" as const,
        confirm: {
          title: `${status === "paused" ? "Resume" : "Pause"} ${name}?`,
          description: status === "paused"
            ? "This sets the client's status to Active and resumes their automations."
            : "This pauses the client's automations. Their data is kept and you can resume them at any time.",
          confirmLabel: status === "paused" ? "Resume client" : "Pause client",
        },
        onSelect: () => setStatus(status === "paused" ? "active" : "paused", status === "paused" ? "Resume" : "Pause"),
      };

  return (
    <RowActions
      name={name}
      items={[
        { label: "View client", icon: "view", href: `/admin/clients/${tenantId}` },
        tab === "clients" && {
          label: "Open tenant account",
          icon: "external",
          control: (
            <OpenTenantAccountButton
              tenantId={tenantId}
              trigger={({ onClick, disabled }) => (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  iconOnly
                  icon={<ExternalLink aria-hidden className="size-4" />}
                  aria-label={`Open tenant account for ${name}`}
                  title="Open tenant account"
                  disabled={disabled}
                  className="touch-target size-8 rounded-control border border-hairline p-0 text-muted hover:text-ink"
                  onClick={onClick}
                />
              )}
            />
          ),
        },
        statusAction,
        tab === "clients" && {
          label: "Offboard client",
          icon: "archive",
          destructive: true,
          confirm: {
            title: `Offboard ${name}?`,
            description: "This moves the client to Offboarded. Their data is kept.",
            confirmLabel: "Offboard client",
          },
          onSelect: () => setStatus("offboarded", "Offboard"),
        },
      ]}
    />
  );
}
