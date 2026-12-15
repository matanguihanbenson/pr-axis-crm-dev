"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Plug } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { WhatsAppConnectButton } from "@/components/shared/WhatsAppConnectButton";
import type { ConnectionItem } from "@/lib/providers/connection-view";

export type { ConnectionItem };

type Tone = "neutral" | "ok" | "warn" | "danger";

function statusView(item: ConnectionItem): { label: string; tone: Tone } {
  if (item.registryStatus === "coming_soon") return { label: "Coming soon", tone: "neutral" };
  if (item.registryStatus === "unavailable") return { label: "Unavailable", tone: "neutral" };
  if (item.connectionStatus === "connected") return { label: "Connected", tone: "ok" };
  if (item.connectionStatus === "needs_reconnect") return { label: "Needs reconnect", tone: "warn" };
  if (item.connectionStatus === "error") return { label: "Error", tone: "danger" };
  if (item.connectionStatus === "revoked") return { label: "Disconnected", tone: "neutral" };
  return { label: "Not connected", tone: "neutral" };
}

/**
 * One Connections surface for the client Settings page and the admin platform
 * settings. Connect is a full-page redirect; the manual option posts to the one
 * manual route; Disconnect revokes. Nothing here reads a token.
 */
export function ConnectionsSection({
  items,
  scope,
  returnTo,
  canWrite,
  title = "Connected accounts",
  description = "The accounts this workspace uses. Connect one on its own sign-in screen, or enter the details manually.",
  error = null,
  notice = null,
  metaAppId = null,
  whatsappLoginConfigId = null,
}: {
  items: ConnectionItem[];
  scope: "platform" | "tenant";
  returnTo: string;
  canWrite: boolean;
  title?: string;
  description?: string;
  error?: string | null;
  notice?: string | null;
  metaAppId?: string | null;
  whatsappLoginConfigId?: string | null;
}) {
  const router = useRouter();
  const [openManual, setOpenManual] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(error);
  const [manualError, setManualError] = useState<string | null>(null);

  async function saveManual(id: string) {
    setBusy(id);
    setManualError(null);
    try {
      const response = await fetch(`/api/oauth/${id}/manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!response.ok || !body.ok) {
        setManualError(body.error ?? "That did not work. Check the details and try again.");
        return;
      }
      setOpenManual(null);
      setFields({});
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(id: string) {
    setBusy(id);
    setMessage(null);
    try {
      const response = await fetch(`/api/oauth/${id}/disconnect`, { method: "POST" });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setMessage(body.error ?? "That did not work. Try again.");
        return;
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader
        title={title}
        description={description}
        info={
          <InfoPopover
            title={title}
            label={title}
            body="Connect signs you in on the provider's own screen, so pr-axis never sees that password. The manual option is the fallback when Connect does not work or the provider gave you a token directly."
            align="end"
          />
        }
      />
      <CardBody className="space-y-3 border-t border-hairline pt-4">
        {notice ? <p className="text-xs text-ok">{notice}</p> : null}
        {message ? (
          <p role="alert" className="text-xs text-danger">
            {message}
          </p>
        ) : null}

        <ul className="divide-y divide-hairline">
          {items.map((item) => {
            const status = statusView(item);
            const locked =
              item.registryStatus === "coming_soon" || item.registryStatus === "unavailable";
            const connected = item.connectionStatus === "connected";
            return (
              <li key={item.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm text-ink">{item.name}</p>
                      <Badge tone={status.tone}>{status.label}</Badge>
                      {item.registryStatus === "beta" ? <Badge tone="warn">Beta</Badge> : null}
                    </div>
                    {/* The badge already says Not connected, so the line under
                        it only appears when it adds something. */}
                    {connected && item.accountLabel ? (
                      <p className="mt-1 text-xs text-muted">Connected as {item.accountLabel}</p>
                    ) : locked ? (
                      <p className="mt-1 text-xs text-muted">
                        {item.statusMessage ?? "This integration is not available yet."}
                      </p>
                    ) : item.connectionStatus === "needs_reconnect" ? (
                      <p className="mt-1 text-xs text-muted">Reconnect to keep this working.</p>
                    ) : null}
                  </div>

                  {canWrite && !locked ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {item.id === "whatsapp" ? (
                        <WhatsAppConnectButton
                          returnTo={returnTo}
                          scope={scope}
                          appId={metaAppId}
                          loginConfigId={whatsappLoginConfigId}
                          label={connected ? "Reconnect WhatsApp" : "Connect WhatsApp"}
                          onError={setMessage}
                        />
                      ) : (
                        // A prefetched Next link would start OAuth as soon as Settings opens.
                        <form action={`/api/oauth/${item.id}/start`} method="get">
                          <input type="hidden" name="scope" value={scope} />
                          <input type="hidden" name="returnTo" value={returnTo} />
                          <Button size="sm" variant="primary" type="submit">
                            {connected ? `Reconnect ${item.name}` : `Connect ${item.name}`}
                          </Button>
                        </form>
                      )}
                      {connected ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy === item.id}
                          onClick={() => void disconnect(item.id)}
                        >
                          Disconnect
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {canWrite && !locked && item.authMethods.includes("manual") && item.manualFields
                  ?.length ? (
                  <div>
                    <button
                      type="button"
                      className="touch-target text-xs text-ink underline underline-offset-2"
                      onClick={() => {
                        setOpenManual(openManual === item.id ? null : item.id);
                        setFields({});
                        setManualError(null);
                      }}
                    >
                      Or enter the details manually
                    </button>

                    {openManual === item.id ? (
                      <div className="mt-3 space-y-3 rounded-control border border-hairline p-3">
                        <p className="text-xs text-muted">
                          Use this if Connect does not work for you, or your provider gave you a
                          token directly.
                        </p>
                        {item.manualFields.map((field) => (
                          <div key={field.key} className="space-y-1">
                            <Input
                              label={field.label}
                              id={`${item.id}-${field.key}`}
                              placeholder={field.placeholder}
                              hint={field.hint}
                              value={fields[field.key] ?? ""}
                              onChange={(event) =>
                                setFields((current) => ({
                                  ...current,
                                  [field.key]: event.target.value,
                                }))
                              }
                            />
                            <a
                              href={field.helpUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="touch-target text-xs text-ink underline underline-offset-2"
                            >
                              Where do I get this?
                            </a>
                          </div>
                        ))}
                        {manualError ? (
                          <p role="alert" className="text-xs text-danger">
                            {manualError}
                          </p>
                        ) : null}
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setOpenManual(null)}
                            disabled={busy === item.id}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busy === item.id}
                            onClick={() => void saveManual(item.id)}
                          >
                            {busy === item.id ? "Checking" : "Save and test"}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>

        {items.length === 0 ? (
          <EmptyState compact icon={Plug} title="No integrations are available yet." />
        ) : null}
      </CardBody>
    </Card>
  );
}
