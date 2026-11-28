"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveN8nAddress } from "@/app/(admin)/admin/system/actions";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import type { N8nAddressSource } from "@/lib/n8n/config";
import { toastFailed } from "@/lib/toast";

const INFO_BODY =
  "n8n runs the automations. The address below is where this platform sends triggers, for every client. It is set once here. Each client's own workflows are created when the client is provisioned.";

const HELP_TEXT =
  "The address of the n8n server, without /webhook at the end. For local development this is usually http://localhost:5679. Only the address you paste here is used, the workflows are listed below.";

const SOURCE_LINE: Record<N8nAddressSource, string> = {
  settings: "Using the address from Settings.",
  environment: "Using the address from the server environment.",
  none: "Not set. Triggers are not sent until an address is saved.",
};

const WORKFLOWS: ReadonlyArray<{ name: string; path: string }> = [
  { name: "Missed-call text-back", path: "/webhook/missed-call" },
  { name: "Instant reply", path: "/webhook/inquiry" },
  { name: "Appointment confirm", path: "/webhook/booking-created" },
  { name: "No-show follow-up", path: "/webhook/no-show" },
  { name: "Review request", path: "/webhook/job-done" },
];

const CLEAR_CONFIRM =
  "Clear the n8n address? Triggers will use the server environment address, or stop if none is set.";

const UNREACHABLE = "Could not reach that address. Check it is correct and that n8n is running.";

export function N8nConnectionSection({
  savedValue,
  source,
}: {
  savedValue: string | null;
  source: N8nAddressSource;
}) {
  const router = useRouter();
  const toast = useToast();
  const [address, setAddress] = useState(savedValue ?? "");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);

  async function persist(value: string) {
    setSaving(true);
    setError(null);
    const outcome = await saveN8nAddress(value);
    setSaving(false);

    if (outcome.error) {
      setError(outcome.error);
      toast.show(toastFailed("save the n8n address", outcome.error));
      return;
    }

    setAddress(outcome.value ?? "");
    setResult("n8n address saved.");
    toast.show({ type: "success", title: "n8n address saved." });
    router.refresh();
  }

  async function runTest() {
    setTesting(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/admin/n8n/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address }),
      });
      const body: unknown = await response.json().catch(() => null);
      const message =
        typeof body === "object" && body !== null && typeof (body as { message?: unknown }).message === "string"
          ? (body as { message: string }).message
          : UNREACHABLE;
      setResult(message);
    } catch {
      setResult(UNREACHABLE);
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="n8n connection"
        description="One address for the whole platform, set by you."
        action={
          <InfoPopover
            title="n8n connection"
            label="n8n connection"
            body={INFO_BODY}
            align="end"
          />
        }
      />
      <CardBody className="space-y-4 border-t border-hairline pt-4">
        <div className="space-y-1">
          <label className="block space-y-1">
            <span className="text-xs text-muted">n8n address</span>
            <input
              type="text"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="https://n8n.pr-axisdev.com"
              maxLength={500}
              spellCheck={false}
              autoComplete="off"
              className="h-10 w-full rounded-control border border-hairline bg-bg px-3 text-sm text-ink placeholder:text-muted/70 focus:border-accent/60 focus:outline-none"
            />
          </label>
          <p className="text-xs text-muted">{HELP_TEXT}</p>
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>

        <p className="text-xs text-muted">{SOURCE_LINE[source]}</p>

        <div className="space-y-1.5">
          <ul className="space-y-1">
            {WORKFLOWS.map((workflow) => (
              <li key={workflow.path} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-ink">{workflow.name}</span>
                <span className="font-mono text-[11px] text-muted">{workflow.path}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">
            Stale-lead and nurture run on a schedule inside n8n. They have no webhook and are not
            triggered from here.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={runTest} disabled={testing || saving}>
            {testing ? "Testing..." : "Test connection"}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setError(null);
              if (address.trim() === "") {
                setClearOpen(true);
                return;
              }
              void persist(address);
            }}
            disabled={saving || testing}
          >
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>

        <p role="status" className="min-h-5 text-xs text-muted">
          {result}
        </p>
      </CardBody>

      <ConfirmDialog
        open={clearOpen}
        title="Clear the n8n address?"
        description={CLEAR_CONFIRM}
        confirmLabel="Clear address"
        onClose={() => setClearOpen(false)}
        onConfirm={() => persist("")}
      />
    </Card>
  );
}
