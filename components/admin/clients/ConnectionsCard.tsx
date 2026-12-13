"use client";

import { useState } from "react";
import { sendConnectLink } from "@/app/(admin)/admin/clients/connection-actions";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import type { ConnectionItem } from "@/lib/providers/connection-view";

function statusLabel(item: ConnectionItem): { label: string; tone: "neutral" | "ok" | "warn" | "danger" } {
  if (item.registryStatus === "coming_soon") return { label: "Coming soon", tone: "neutral" };
  if (item.registryStatus === "unavailable") return { label: "Unavailable", tone: "neutral" };
  if (item.connectionStatus === "connected") return { label: "Connected", tone: "ok" };
  if (item.connectionStatus === "needs_reconnect") return { label: "Needs reconnect", tone: "warn" };
  if (item.connectionStatus === "error") return { label: "Error", tone: "danger" };
  return { label: "Not connected", tone: "neutral" };
}

/**
 * The client's own connections. The admin cannot connect for them, because the
 * admin does not hold the client's provider login: each row sends a link.
 */
export function ConnectionsCard({
  tenantId,
  items,
}: {
  tenantId: string;
  items: ConnectionItem[];
}) {
  const [expected, setExpected] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ error: string | null; notice: string | null; url: string | null }>(
    { error: null, notice: null, url: null },
  );

  async function send(id: string) {
    setBusy(id);
    setResult({ error: null, notice: null, url: null });
    try {
      setResult(await sendConnectLink(tenantId, id, expected[id] ?? ""));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Connections"
        description="The client connects their own account from a link. You never type their provider password."
      />
      <CardBody className="space-y-3 border-t border-hairline pt-4">
        {result.error ? (
          <p role="alert" className="text-xs text-danger">
            {result.error}
          </p>
        ) : null}
        {result.notice ? <p className="text-xs text-ok">{result.notice}</p> : null}
        {result.url ? (
          <p className="break-all font-mono text-[0.6875rem] text-muted">{result.url}</p>
        ) : null}

        <ul className="divide-y divide-hairline">
          {items.map((item) => {
            const status = statusLabel(item);
            const locked =
              item.registryStatus === "coming_soon" || item.registryStatus === "unavailable";
            return (
              <li key={item.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm text-ink">{item.name}</p>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {item.connectionStatus === "connected" && item.accountLabel
                        ? `Connected as ${item.accountLabel}`
                        : locked
                          ? (item.statusMessage ?? "Not available yet.")
                          : "Not connected yet."}
                    </p>
                  </div>
                  {locked ? null : (
                    <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
                      <Input
                        label="Expected account"
                        id={`expected-${item.id}`}
                        isLabelHidden
                        placeholder="Optional: account email"
                        value={expected[item.id] ?? ""}
                        onChange={(event) =>
                          setExpected((current) => ({ ...current, [item.id]: event.target.value }))
                        }
                        className="min-w-0 flex-1"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy === item.id}
                        onClick={() => void send(item.id)}
                      >
                        {busy === item.id ? "Sending" : "Send connect link"}
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </CardBody>
    </Card>
  );
}
