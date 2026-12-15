"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import {
  CalendarDays,
  CreditCard,
  Globe,
  Mail,
  MessageCircle,
  Phone,
  Plug,
  Star,
  ThumbsUp,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { WhatsAppConnectButton } from "@/components/shared/WhatsAppConnectButton";
import { useSettingsDirty } from "@/components/client/SettingsTabs";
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

function settingsStatusView(item: ConnectionItem): {
  label: string;
  tone: Tone;
  lines: string[];
} {
  const restricted =
    item.registryStatus === "beta" ||
    item.registryStatus === "coming_soon" ||
    item.registryStatus === "unavailable";
  const accountLine = item.accountLabel ? `Connected as ${item.accountLabel}` : null;

  if (item.connectionStatus === "needs_reconnect") {
    return {
      label: "Needs attention",
      tone: "warn",
      lines: ["Reconnect to keep this working.", accountLine].filter(
        (line): line is string => Boolean(line),
      ),
    };
  }
  if (item.connectionStatus === "error") {
    return {
      label: "Needs attention",
      tone: "warn",
      lines: [
        item.statusMessage ?? "Reconnect to fix this connection.",
        accountLine,
      ].filter((line): line is string => Boolean(line)),
    };
  }
  if (item.connectionStatus === "connected") {
    if (restricted) {
      return {
        label: "Needs attention",
        tone: "warn",
        lines: [
          item.statusMessage ?? "Set up, but not yet approved for other pages.",
          accountLine,
        ].filter((line): line is string => Boolean(line)),
      };
    }
    return {
      label: "Connected",
      tone: "ok",
      lines: accountLine ? [accountLine] : [],
    };
  }
  if (restricted) {
    return {
      label: "Not connected",
      tone: "neutral",
      lines: [
        item.statusMessage ??
          (item.registryStatus === "beta"
            ? "Not yet approved for other pages."
            : "This integration is not available yet."),
      ],
    };
  }
  return { label: "Not connected", tone: "neutral", lines: [] };
}

function serviceIcon(item: ConnectionItem): LucideIcon {
  const id = item.id.toLowerCase();
  const name = item.name.toLowerCase();
  if (id.includes("review") || name.includes("review")) return Star;
  if (id.includes("website") || name.includes("website")) return Globe;
  if (id === "google" || name.includes("calendar")) return CalendarDays;
  if (id === "facebook" || name.includes("facebook")) return ThumbsUp;
  if (id === "whatsapp" || name.includes("whatsapp")) return MessageCircle;
  if (id === "plivo" || id === "twilio" || name.includes("phone")) return Phone;
  if (id === "gmail" || id === "resend" || name.includes("email")) return Mail;
  if (id === "stripe" || name.includes("stripe")) return CreditCard;
  return Plug;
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
  layout = "default",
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
  /** The client Settings rows use one icon, one status and one action per service. */
  layout?: "default" | "settings";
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
  const settingsLayout = layout === "settings";
  const manualDirty =
    settingsLayout &&
    openManual !== null &&
    Object.values(fields).some((value) => value.trim().length > 0);
  useSettingsDirty("connections", manualDirty);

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

  const feedback = (
    <>
      {notice ? <p className="text-xs text-ok">{notice}</p> : null}
      {message ? (
        <p role="alert" className="text-xs text-danger">
          {message}
        </p>
      ) : null}
    </>
  );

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
      <CardBody
        className={
          settingsLayout
            ? "border-t border-hairline"
            : "space-y-3 border-t border-hairline pt-4"
        }
      >
        {settingsLayout ? (
          <>
            {notice || message ? (
              <div className="space-y-2 px-4 pt-4">{feedback}</div>
            ) : null}
            <ul className="divide-y divide-hairline">
              {items.map((item) => {
                const status = settingsStatusView(item);
                const locked =
                  item.registryStatus === "coming_soon" ||
                  item.registryStatus === "unavailable";
                const connected = item.connectionStatus === "connected";
                const needsReconnect =
                  item.connectionStatus === "needs_reconnect" ||
                  item.connectionStatus === "error";
                const actionLabel = connected
                  ? "Disconnect"
                  : needsReconnect
                    ? "Reconnect"
                    : "Connect";
                const Icon = serviceIcon(item);
                return (
                  <li key={item.id} className="space-y-3 px-4 py-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className="flex size-9 shrink-0 items-center justify-center rounded-full border border-hairline bg-raised text-muted"
                          aria-hidden
                        >
                          <Icon className="size-4" />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-medium text-ink">{item.name}</p>
                            <Badge tone={status.tone}>{status.label}</Badge>
                            {item.registryStatus === "beta" ? (
                              <Badge tone="warn">Beta</Badge>
                            ) : null}
                          </div>
                          {status.lines.map((line) => (
                            <p key={line} className="text-xs text-muted">
                              {line}
                            </p>
                          ))}
                        </div>
                      </div>

                      {canWrite && !locked ? (
                        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                          {connected ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy === item.id}
                              onClick={() => void disconnect(item.id)}
                            >
                              Disconnect
                            </Button>
                          ) : item.id === "whatsapp" ? (
                            <WhatsAppConnectButton
                              returnTo={returnTo}
                              scope={scope}
                              appId={metaAppId}
                              loginConfigId={whatsappLoginConfigId}
                              label={actionLabel}
                              onError={setMessage}
                            />
                          ) : (
                            // A prefetched Next link would start OAuth as soon as Settings opens.
                            <form action={`/api/oauth/${item.id}/start`} method="get">
                              <input type="hidden" name="scope" value={scope} />
                              <input type="hidden" name="returnTo" value={returnTo} />
                              <Button size="sm" variant="primary" type="submit">
                                {actionLabel}
                              </Button>
                            </form>
                          )}
                        </div>
                      ) : null}
                    </div>

                    {canWrite && !locked && item.authMethods.includes("manual") && item.manualFields
                      ?.length ? (
                      <div className="sm:pl-12">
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
                                onClick={() => {
                                  setOpenManual(null);
                                  setFields({});
                                  setManualError(null);
                                }}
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
              <div className="p-4">
                <EmptyState compact icon={Plug} title="No integrations are available yet." />
              </div>
            ) : null}
          </>
        ) : (
          <>
            {feedback}

            <ul className="divide-y divide-hairline">
              {items.map((item) => {
                const status = statusView(item);
                const locked =
                  item.registryStatus === "coming_soon" ||
                  item.registryStatus === "unavailable";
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
                                onClick={() => {
                                  setOpenManual(null);
                                  setFields({});
                                  setManualError(null);
                                }}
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
          </>
        )}
      </CardBody>
    </Card>
  );
}
