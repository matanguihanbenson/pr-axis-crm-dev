"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import type { SettingSource } from "@/lib/db/systemSettings";
import { toastFailed } from "@/lib/toast";

export type SecretSaveResult = { error: string | null; notice: string | null };

/**
 * One masked platform secret: last four characters after save, Replace, an
 * optional Generate and Copy, a source line, and a test button. The two
 * Settings sections differ only in their copy and their extra actions.
 */
export function SecretKeySection({
  title,
  infoBody,
  fieldLabel,
  placeholder,
  helpText,
  sourceLines,
  source,
  savedLastFour,
  clearTitle,
  clearDescription,
  saveConfirmTitle,
  saveConfirmDescription,
  warning,
  testEndpoint,
  testLabel,
  save,
  generate,
  copy,
}: {
  title: string;
  infoBody: string;
  fieldLabel: string;
  placeholder: string;
  helpText: string;
  sourceLines: Record<SettingSource, string>;
  source: SettingSource;
  savedLastFour: string | null;
  clearTitle: string;
  clearDescription: string;
  saveConfirmTitle?: string;
  saveConfirmDescription?: string;
  warning?: string;
  testEndpoint: string;
  testLabel: string;
  save: (value: string) => Promise<SecretSaveResult>;
  generate?: () => Promise<{ key: string | null; error: string | null }>;
  copy?: () => Promise<{ value: string | null; error: string | null }>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState(savedLastFour === null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmKind, setConfirmKind] = useState<"save" | "clear" | null>(null);

  const showSaved = Boolean(savedLastFour) && !editing;
  const busy = saving || testing;

  async function persist(next: string) {
    setSaving(true);
    setError(null);
    const outcome = await save(next);
    setSaving(false);

    if (outcome.error) {
      setError(outcome.error);
      setResult(null);
      toast.show(toastFailed(`save the ${fieldLabel.toLowerCase()}`, outcome.error));
      return;
    }

    setValue("");
    setEditing(false);
    setResult(outcome.notice);
    if (outcome.notice) toast.show({ type: "success", title: outcome.notice });
    router.refresh();
  }

  async function runTest() {
    setTesting(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch(testEndpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: value }),
      });
      const body: unknown = await response.json().catch(() => null);
      const message =
        typeof body === "object" && body !== null && typeof (body as { message?: unknown }).message === "string"
          ? (body as { message: string }).message
          : "Could not reach the service. Try again.";
      setResult(message);
    } catch {
      setResult("Could not reach the service. Try again.");
    } finally {
      setTesting(false);
    }
  }

  async function runGenerate() {
    if (!generate) return;
    setError(null);
    const outcome = await generate();
    if (outcome.error || !outcome.key) {
      setError(outcome.error ?? "A key was not generated.");
      return;
    }
    setValue(outcome.key);
    setEditing(true);
    setResult(null);
  }

  async function runCopy() {
    if (!copy) return;
    setError(null);
    const outcome = await copy();
    if (outcome.error || !outcome.value) {
      setError(outcome.error ?? "The key was not copied.");
      toast.show(toastFailed("copy the key", outcome.error ?? "The key was not copied."));
      return;
    }

    try {
      await navigator.clipboard.writeText(outcome.value);
      setResult("Write-back key copied.");
      toast.show({ type: "success", title: "Write-back key copied." });
    } catch {
      setError("The browser blocked the copy. Select the key and copy it manually.");
    }
  }

  return (
    <Card>
      <CardHeader
        title={title}
        action={<InfoPopover title={title} label={title} body={infoBody} align="end" />}
      />
      <CardBody className="space-y-4 border-t border-hairline pt-4">
        <div className="space-y-1">
          <span className="block text-xs text-muted">{fieldLabel}</span>
          {showSaved ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm text-ink">...{savedLastFour}</span>
              <Button
                variant="ghost"
                onClick={() => {
                  setEditing(true);
                  setValue("");
                  setError(null);
                  setResult(null);
                }}
                disabled={busy}
              >
                Replace
              </Button>
            </div>
          ) : (
            <input
              type="password"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={placeholder}
              maxLength={1000}
              autoComplete="new-password"
              spellCheck={false}
              className="h-10 w-full rounded-control border border-hairline bg-bg px-3 text-sm text-ink placeholder:text-muted/70 focus:border-accent/60 focus:outline-none"
            />
          )}
          <p className="text-xs text-muted">{helpText}</p>
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>

        {generate || copy ? (
          <div className="flex flex-wrap items-center gap-2">
            {generate ? (
              <Button variant="secondary" onClick={runGenerate} disabled={busy}>
                Generate
              </Button>
            ) : null}
            {copy ? (
              <Button variant="secondary" onClick={runCopy} disabled={busy}>
                Copy
              </Button>
            ) : null}
          </div>
        ) : null}

        <p className="text-xs text-muted">{sourceLines[source]}</p>

        {warning ? <p className="text-xs text-warning">{warning}</p> : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={runTest} disabled={busy || !value.trim()}>
            {testing ? "Testing..." : testLabel}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setError(null);
              if (!value.trim() && savedLastFour) {
                setConfirmKind("clear");
                return;
              }
              if (saveConfirmTitle) {
                setConfirmKind("save");
                return;
              }
              void persist(value);
            }}
            disabled={busy || (!value.trim() && !savedLastFour)}
          >
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>

        <p role="status" className="min-h-5 text-xs text-muted">
          {result}
        </p>
      </CardBody>

      <ConfirmDialog
        open={confirmKind !== null}
        title={confirmKind === "save" ? (saveConfirmTitle ?? clearTitle) : clearTitle}
        description={
          confirmKind === "save" ? (saveConfirmDescription ?? clearDescription) : clearDescription
        }
        confirmLabel={confirmKind === "save" ? "Save key" : "Clear key"}
        onClose={() => setConfirmKind(null)}
        onConfirm={() => persist(confirmKind === "save" ? value : "")}
      />
    </Card>
  );
}
