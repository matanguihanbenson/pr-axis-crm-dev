"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { saveTenantCredential } from "@/app/(admin)/admin/clients/actions";
import { KeyRound } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, PasswordInput, Select } from "@/components/ui/Input";
import type { CredentialLabel } from "@/lib/db/clients";
import { EMPTY_SETTINGS_STATE, type SettingsState } from "@/lib/forms/states";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

const PROVIDERS = [
  { value: "plivo", label: "Plivo" },
  { value: "twilio", label: "Twilio" },
  { value: "resend", label: "Resend" },
  { value: "stripe", label: "Stripe" },
  { value: "google", label: "Google" },
] as const;

export function CredentialsCard({
  tenantId,
  tenantProvider,
  credentials,
}: {
  tenantId: string;
  tenantProvider: string;
  credentials: CredentialLabel[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(
    saveTenantCredential,
    EMPTY_SETTINGS_STATE,
  );
  const toast = useToast();

  useEffect(() => {
    if (state.notice) {
      setEditing(null);
      toast.show(TOAST_COPY.credentialAdded(label));
      router.refresh();
    }
    if (state.error) toast.show(toastFailed("save the credential", state.error));
  }, [state, label, toast, router]);

  const byProvider = new Map(credentials.map((row) => [row.provider, row]));

  return (
    <Card>
      <CardHeader
        title="Credentials"
        info={
          <InfoPopover
            title="Credentials"
            label="credentials"
            body="The client's provider accounts, like their Plivo or Stripe account. You can see that a credential exists, never the credential itself. Only the server can read it."
          />
        }
      />
      <CardBody>
        {state.notice ? <p className="mb-3 text-xs text-ok">{state.notice}</p> : null}

        {editing ? (
          <form action={formAction} className="space-y-3">
            <input type="hidden" name="tenantId" value={tenantId} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="Provider"
                id="provider"
                name="provider"
                options={PROVIDERS.map((provider) => ({
                  value: provider.value,
                  label: provider.label,
                }))}
                defaultValue={editing}
                error={state.fields.provider}
                required
              />
              <Input
                label="Label"
                id="credentialLabel"
                name="label"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                placeholder="Plivo, Plumber Co"
                error={state.fields.label}
                required
              />
            </div>
            <PasswordInput
              label="Value"
              id="credentialValue"
              name="value"
              autoComplete="off"
              error={state.fields.value}
              hint="Encrypted before it is stored. It is never shown again."
              required
            />
            {state.error ? (
              <p role="alert" className="text-xs text-danger">
                {state.error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditing(null)} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={pending}>
                {pending ? "Saving" : "Save credential"}
              </Button>
            </div>
          </form>
        ) : credentials.length === 0 ? (
          <EmptyState
            compact
            icon={KeyRound}
            title="No credentials set yet."
            action={
              <Button variant="primary" size="sm" onClick={() => { setLabel(""); setEditing(tenantProvider); }}>
                Add credential
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-hairline">
            {PROVIDERS.map((provider) => {
              const row = byProvider.get(provider.value);
              return (
                <li key={provider.value} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-sm text-ink">{provider.label}</p>
                    <p className="text-xs text-muted">{row ? row.label : "No label yet"}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={row ? "text-xs text-ok" : "text-xs text-muted"}>
                      {row ? "Set" : "Not set"}
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setLabel(row?.label ?? "");
                        setEditing(provider.value);
                      }}
                    >
                      {row ? "Replace" : "Add"}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
