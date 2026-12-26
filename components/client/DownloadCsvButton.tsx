"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import type { ListExportKind } from "@/lib/db/list-export";
import { TOAST_COPY } from "@/lib/toast";

/**
 * Downloads the current list through the server export route. The server
 * applies the signed-in tenant, module access and the same filters as the
 * screen; the browser only turns the returned CSV into a file.
 */
export function DownloadCsvButton({
  kind,
  params,
}: {
  kind: ListExportKind;
  params?: Record<string, string | undefined>;
}) {
  const toast = useToast();
  const [pending, setPending] = useState(false);

  async function download() {
    if (pending) return;
    setPending(true);
    const loadingId = toast.show(TOAST_COPY.csvPreparing());
    try {
      const search = new URLSearchParams({ kind });
      for (const [name, value] of Object.entries(params ?? {})) {
        if (value !== undefined && value !== "") search.set(name, value);
      }
      const response = await fetch(`/export?${search.toString()}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.toLowerCase().includes("text/csv")) {
        throw new Error("The export route did not return a CSV.");
      }
      const disposition = response.headers.get("content-disposition") ?? "";
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `${kind}.csv`;
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      if (loadingId) toast.dismiss(loadingId);
      toast.show(TOAST_COPY.csvDownloaded(filename));
    } catch {
      if (loadingId) toast.dismiss(loadingId);
      toast.show(TOAST_COPY.csvNotDownloaded());
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      icon={<Download className="size-4" aria-hidden />}
      isLoading={pending}
      onClick={download}
    >
      Download this list
    </Button>
  );
}
