"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { YEAR_PAGE, yearPageYears } from "@/lib/year-page";
import { TOAST_COPY } from "@/lib/toast";

/** The owner downloads one A4 page for a whole year, built on the server. */
export function YearPageCard({ today, canDownload }: { today: string; canDownload: boolean }) {
  const toast = useToast();
  const years = yearPageYears(today);
  const [year, setYear] = useState(years[0]?.key ?? today.slice(0, 4));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const other = years.find((option) => option.key !== year) ?? null;

  async function download() {
    if (pending) return;
    setPending(true);
    setError(null);
    const loadingId = toast.show(TOAST_COPY.yearPageBuilding());
    try {
      const response = await fetch(`/reports/year/pdf?year=${encodeURIComponent(year)}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const type = (response.headers.get("content-type") ?? "").toLowerCase();
      if (!response.ok || !type.includes("application/pdf")) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body && typeof body.error === "string" ? body.error : YEAR_PAGE.failed,
        );
      }
      const disposition = response.headers.get("content-disposition") ?? "";
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `year-${year}.pdf`;
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      if (loadingId) toast.dismiss(loadingId);
      toast.show(TOAST_COPY.yearPageReady(filename));
    } catch (cause) {
      if (loadingId) toast.dismiss(loadingId);
      setError(cause instanceof Error ? cause.message : YEAR_PAGE.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader title={YEAR_PAGE.title} description={YEAR_PAGE.description} />
      <CardBody className="space-y-3 border-t border-hairline pt-4">
        {canDownload ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium tabular-nums text-ink">{year}</p>
              {other ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11"
                  disabled={pending}
                  onClick={() => setYear(other.key)}
                >
                  {YEAR_PAGE.lastYear}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11"
                icon={<Download className="size-4" aria-hidden />}
                isLoading={pending}
                onClick={download}
              >
                {YEAR_PAGE.download}
              </Button>
            </div>
            {error ? (
              <p role="alert" className="text-xs wrap-anywhere text-danger">
                {error}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-xs text-muted">Only the owner can download this page.</p>
        )}
      </CardBody>
    </Card>
  );
}
