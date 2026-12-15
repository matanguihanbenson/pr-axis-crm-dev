"use client";

import { useActionState, useState } from "react";
import {
  addProviderRow,
  removeProviderRow,
  saveProviderRow,
} from "@/app/(admin)/admin/system/provider-actions";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { Plug } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { EMPTY_SETTINGS_STATE, type SettingsState } from "@/lib/forms/states";
import type { Provider } from "@/lib/providers/registry";

const STATUS_OPTIONS = ["available", "beta", "coming_soon", "unavailable"].map((status) => ({
  value: status,
  label: status.replace("_", " "),
}));

const TONE = {
  available: "ok",
  beta: "warn",
  coming_soon: "neutral",
  unavailable: "neutral",
} as const;

function Row({ provider }: { provider: Provider }) {
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(
    saveProviderRow,
    EMPTY_SETTINGS_STATE,
  );
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <form action={formAction} className="space-y-3">
        <input type="hidden" name="id" value={provider.id} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm text-ink">{provider.name}</p>
              <Badge tone={TONE[provider.status]}>{provider.status.replace("_", " ")}</Badge>
            </div>
            <p className="mt-1 font-mono text-[0.6875rem] text-muted">
              {provider.id} · {provider.category} · {provider.authMethods.join(", ")}
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Select
            label="Status"
            id={`status-${provider.id}`}
            name="status"
            options={STATUS_OPTIONS}
            defaultValue={provider.status}
          />
          <Input
            label="Status message"
            id={`message-${provider.id}`}
            name="statusMessage"
            defaultValue={provider.statusMessage ?? ""}
            placeholder="Meta App Review pending"
          />
          <Input
            label="Enabled for tenant ids"
            id={`enabled-${provider.id}`}
            name="enabledFor"
            defaultValue={provider.enabledFor.join(", ")}
            hint="Beta only. Empty means every tenant."
          />
        </div>

        {state.error ? <p className="text-xs text-danger">{state.error}</p> : null}
        {state.notice ? <p className="text-xs text-ok">{state.notice}</p> : null}
        {removeError ? <p className="text-xs text-danger">{removeError}</p> : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
          <Button
            size="sm"
            variant="ghost"
            type="button"
            disabled={removing}
            onClick={() => setConfirming(true)}
          >
            {removing ? "Removing" : "Remove"}
          </Button>
          <Button type="submit" size="sm" variant="secondary" disabled={pending}>
            {pending ? "Saving" : "Save row"}
          </Button>
        </div>
      </form>

      {confirming ? (
        <ConfirmDialog
          open
          title={`Remove ${provider.name}?`}
          description="It leaves the registry, so no client can connect it until you add it back. The adapter file stays, and the same slug works again."
          confirmLabel="Remove"
          destructive
          onClose={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            setRemoving(true);
            setRemoveError(null);
            void removeProviderRow(provider.id)
              .then((result) => {
                if (result.error) setRemoveError(result.error);
              })
              .finally(() => setRemoving(false));
          }}
        />
      ) : null}
    </li>
  );
}

export function RegistryPanel({ providers }: { providers: Provider[] }) {
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(
    addProviderRow,
    EMPTY_SETTINGS_STATE,
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Integration registry"
          description="One row per integration. A status change is live at once, with no redeploy."
        />
        <CardBody className="border-t border-hairline pt-4">
          {providers.length === 0 ? (
            <EmptyState
              compact
              icon={Plug}
              title="No integrations registered"
              description="Add one below."
            />
          ) : (
            <ul className="divide-y divide-hairline">
              {providers.map((provider) => (
                <Row key={provider.id} provider={provider} />
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Add an integration"
          description="The adapter file must already exist in lib/providers. A row alone never pretends a connection works."
        />
        <CardBody className="border-t border-hairline pt-4">
          <form action={formAction} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Slug" id="new-provider-id" name="id" placeholder="google-calendar" required />
              <Input label="Name" id="new-provider-name" name="name" placeholder="Google Calendar" required />
              <Select
                label="Category"
                id="new-provider-category"
                name="category"
                options={[
                  "telephony",
                  "email",
                  "calendar",
                  "social",
                  "messaging",
                  "payment",
                ].map((category) => ({ value: category, label: category }))}
                defaultValue="messaging"
              />
              <Select
                label="Status"
                id="new-provider-status"
                name="status"
                options={STATUS_OPTIONS}
                defaultValue="coming_soon"
              />
              <Input
                label="Auth methods"
                id="new-provider-auth"
                name="authMethods"
                placeholder="oauth, manual"
                hint="Comma separated: oauth, manual."
              />
              <Input
                label="Capabilities"
                id="new-provider-capabilities"
                name="capabilities"
                placeholder="send_sms, calendar"
                hint="Comma separated. Modules ask for a capability, never a name."
              />
            </div>
            {state.error ? (
              <p role="alert" className="text-xs text-danger">
                {state.error}
              </p>
            ) : null}
            {state.notice ? <p className="text-xs text-ok">{state.notice}</p> : null}
            <div className="flex justify-end">
              <Button type="submit" size="sm" variant="primary" disabled={pending}>
                {pending ? "Adding" : "Add row"}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
