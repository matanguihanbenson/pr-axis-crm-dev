"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { TOAST_COPY } from "@/lib/toast";

/** Asks the contacts route for the file, then downloads what the server built. */
export function ContactCsvButton({
  params,
}: {
  params: { q?: string; company?: string; tag?: string; filter?: string };
}) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    if (pending) return;
    setPending(true);
    setError(null);
    const loadingId = toast.show(TOAST_COPY.contactsCsvBuilding());
    try {
      const search = new URLSearchParams();
      for (const [name, value] of Object.entries(params)) {
        if (value) search.set(name, value);
      }
      const response = await fetch(`/contacts/export?${search.toString()}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok) {
        const reason = (await response.text()).trim();
        throw new Error(reason || "The file could not be made. Try again.");
      }
      if (!type.toLowerCase().includes("text/csv")) {
        throw new Error("The file could not be made. Try again.");
      }
      const disposition = response.headers.get("content-disposition") ?? "";
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "contacts.csv";
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      if (loadingId) toast.dismiss(loadingId);
      toast.show(TOAST_COPY.contactsCsvReady(filename));
    } catch (cause) {
      if (loadingId) toast.dismiss(loadingId);
      setError(cause instanceof Error ? cause.message : "The file could not be made. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        icon={<Download className="size-4" aria-hidden />}
        isLoading={pending}
        onClick={download}
      >
        Export as CSV
      </Button>
      {error ? (
        <p role="alert" className="text-xs wrap-anywhere text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
