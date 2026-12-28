"use client";

import { Database, Download } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DATA_EXPORT_COPY, type DataExportFormat } from "@/lib/data-export";
import { TOAST_COPY } from "@/lib/toast";

/**
 * The owner downloads one JSON file of the whole business from the server.
 * The button shows the loading state at once, and the file is offered only
 * after the server answers with the complete JSON.
 */
export function DataExportCard({ canDownload }: { canDownload: boolean }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [format, setFormat] = useState<DataExportFormat>("zip");

  async function download() {
    if (pending) return;
    setPending(true);
    setError(null);
    const loadingId = toast.show(TOAST_COPY.dataExportBuilding());
    try {
      const response = await fetch(
        format === "zip" ? "/settings/data/export?format=zip" : "/settings/data/export",
        { credentials: "same-origin", cache: "no-store" },
      );
      const type = (response.headers.get("content-type") ?? "").toLowerCase();
      const expected = format === "zip" ? "application/zip" : "application/json";
      if (!response.ok || !type.includes(expected)) {
        throw new Error(DATA_EXPORT_COPY.failed);
      }
      const disposition = response.headers.get("content-disposition") ?? "";
      const filename =
        /filename="([^"]+)"/.exec(disposition)?.[1] ??
        (format === "zip" ? "my-business.zip" : "pr-axis-data.json");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      if (loadingId) toast.dismiss(loadingId);
      toast.show(TOAST_COPY.dataExportReady(filename));
    } catch {
      if (loadingId) toast.dismiss(loadingId);
      setError(DATA_EXPORT_COPY.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={DATA_EXPORT_COPY.title}
        description={DATA_EXPORT_COPY.description}
        icon={<Database className="size-4" aria-hidden />}
      />
      <CardBody className="space-y-3 border-t border-hairline pt-4">
        {canDownload ? (
          <>
            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-ink">
                {DATA_EXPORT_COPY.formatLegend}
              </legend>
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                {([
                  { value: "zip", label: DATA_EXPORT_COPY.formatZip },
                  { value: "json", label: DATA_EXPORT_COPY.formatJson },
                ] as const).map((option) => (
                  <label
                    key={option.value}
                    className="flex min-h-11 items-center gap-2 text-sm text-ink"
                  >
                    <input
                      type="radio"
                      name="data-export-format"
                      value={option.value}
                      checked={format === option.value}
                      onChange={() => setFormat(option.value)}
                      className="size-4 accent-[color:var(--accent)]"
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="text-xs text-muted">
              {format === "zip" ? DATA_EXPORT_COPY.holdsZip : DATA_EXPORT_COPY.holdsJson}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-11"
              icon={<Download className="size-4" aria-hidden />}
              isLoading={pending}
              onClick={download}
            >
              {DATA_EXPORT_COPY.download}
            </Button>
            {error ? (
              <p role="alert" className="text-xs wrap-anywhere text-danger">
                {error}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-xs text-muted">{DATA_EXPORT_COPY.ownerOnly}</p>
        )}
      </CardBody>
    </Card>
  );
}
