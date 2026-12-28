"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { MONTH_PAGE, monthPageMonths } from "@/lib/month-page";
import { TOAST_COPY } from "@/lib/toast";

/** The owner downloads one A4 page for a month, built on the server. */
export function MonthPageCard({ today, canDownload }: { today: string; canDownload: boolean }) {
  const toast = useToast();
  const months = monthPageMonths(today);
  const [month, setMonth] = useState(months[0]?.key ?? today.slice(0, 7));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    if (pending) return;
    setPending(true);
    setError(null);
    const loadingId = toast.show(TOAST_COPY.monthPageBuilding());
    try {
      const response = await fetch(`/reports/month/pdf?month=${encodeURIComponent(month)}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const type = (response.headers.get("content-type") ?? "").toLowerCase();
      if (!response.ok || !type.includes("application/pdf")) throw new Error(MONTH_PAGE.failed);
      const disposition = response.headers.get("content-disposition") ?? "";
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `month-${month}.pdf`;
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      if (loadingId) toast.dismiss(loadingId);
      toast.show(TOAST_COPY.monthPageReady(filename));
    } catch {
      if (loadingId) toast.dismiss(loadingId);
      setError(MONTH_PAGE.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader title={MONTH_PAGE.title} description={MONTH_PAGE.description} />
      <CardBody className="space-y-3 border-t border-hairline pt-4">
        {canDownload ? (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink">
                {MONTH_PAGE.monthLabel}
                <select
                  value={month}
                  onChange={(event) => setMonth(event.target.value)}
                  className="min-h-11 w-full rounded-control border border-hairline bg-raised px-3 text-sm text-ink sm:w-56"
                >
                  {months.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11"
                icon={<Download className="size-4" aria-hidden />}
                isLoading={pending}
                onClick={download}
              >
                {MONTH_PAGE.download}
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
