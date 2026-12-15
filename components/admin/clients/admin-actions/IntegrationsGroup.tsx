"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { resetIntegration } from "@/app/(admin)/admin/clients/actions";
import { ActionPanel } from "@/components/admin/clients/admin-actions/ActionPanel";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { IntegrationId, TenantIntegration } from "@/lib/integrations";
import { Plug } from "lucide-react";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function IntegrationsGroup({
  tenantId,
  businessName,
  integrations,
}: {
  tenantId: string;
  businessName: string;
  integrations: TenantIntegration[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState<TenantIntegration | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function reset(integration: IntegrationId) {
    startTransition(async () => {
      setError(null);
      const result = await resetIntegration(tenantId, integration);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("reset the integration", result.error));
        return;
      }
      const name = selected?.name ?? integration;
      toast.show(TOAST_COPY.integrationReset(name, businessName));
      setSelected(null);
      router.refresh();
    });
  }

  return (
    <ActionPanel
      icon={Plug}
      title="Integrations"
      description="Connect the client's services and replace their credentials."
    >

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      {integrations.length === 0 ? (
        <EmptyState compact icon={Plug} title="No integrations connected." />
      ) : (
        <ul className="divide-y divide-hairline">
          {integrations.map((integration) => (
            <li
              key={integration.id}
              className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="text-sm text-ink">{integration.name}</p>
                <p className="text-xs text-muted">{integration.label ?? "No credential stored"}</p>
              </div>
              <div className="flex items-center gap-3">
                <Badge tone={integration.connected ? "ok" : "neutral"}>
                  {integration.connected ? "Connected" : "Disconnected"}
                </Badge>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!integration.connected || pending}
                  onClick={() => setSelected(integration)}
                >
                  Reset
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={selected !== null}
        title={`Reset the ${selected?.name ?? ""} connection?`}
        description={`Reset the ${selected?.name ?? ""} connection for ${businessName}? The client will need to reconnect it. We will do it together on a call.`}
        confirmLabel="Reset connection"
        destructive
        onClose={() => setSelected(null)}
        onConfirm={() => {
          if (selected) reset(selected.id);
        }}
      />

      <p className="text-xs text-muted">
        A credential value is never shown. Replace one in the Credentials card.
      </p>
    </ActionPanel>
  );
}
