"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { setInvoiceRepeatStateAction } from "@/app/(client)/invoices/actions";
import type { CustomerInvoiceRepeat } from "@/lib/db/customer-invoice-repeats";
import {
  INVOICE_REPEAT,
  repeatCadenceWords,
  repeatModeWords,
} from "@/lib/invoice-repeats";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { formatDate } from "@/lib/utils/format";

/**
 * The one Repeat list. The On switch turns a schedule on or off; a stopped
 * schedule is closed for good and its switch says why.
 */
export function RepeatSchedules({
  repeats,
  canWrite,
}: {
  repeats: CustomerInvoiceRepeat[];
  canWrite: boolean;
}) {
  if (repeats.length === 0) {
    return <p className="text-sm text-muted">{INVOICE_REPEAT.listEmpty}</p>;
  }

  return (
    <ul className="divide-y divide-hairline rounded-control border border-hairline">
      {repeats.map((repeat) => {
        const stopped = repeat.state === "stopped";
        return (
          <li key={repeat.id} className="space-y-2 px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="font-medium text-ink wrap-anywhere">
                  {repeat.customerName || INVOICE_REPEAT.noClient}
                </p>
                <p className="text-sm tabular-nums text-ink">
                  {invoiceMoneyWords(repeat.totalCents, repeat.currency)}
                </p>
                <p className="text-xs text-muted">
                  {repeatCadenceWords(repeat.frequency, repeat.intervalWeeks)}. Each copy is{" "}
                  {repeatModeWords(repeat.mode)}.
                </p>
                <p className="text-xs tabular-nums text-muted">
                  {stopped
                    ? INVOICE_REPEAT.stopped
                    : `${INVOICE_REPEAT.next}: ${formatDate(repeat.nextDate, "UTC")}`}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <Badge
                  tone={
                    repeat.state === "active"
                      ? "ok"
                      : repeat.state === "paused"
                        ? "warn"
                        : "neutral"
                  }
                >
                  {INVOICE_REPEAT[repeat.state]}
                </Badge>
                {canWrite ? (
                  <OptimisticSwitch
                    label={`${INVOICE_REPEAT.on}: ${repeat.customerName || INVOICE_REPEAT.noClient}`}
                    value={repeat.state === "active"}
                    disabled={stopped}
                    disabledReason={stopped ? INVOICE_REPEAT.stoppedClosed : undefined}
                    save={async (next) => {
                      const result = await setInvoiceRepeatStateAction(
                        repeat.id,
                        next ? "active" : "paused",
                      );
                      return { enabled: next, error: result.error };
                    }}
                    successToast={(next) => ({
                      type: "success",
                      title: next ? INVOICE_REPEAT.resumeDone : INVOICE_REPEAT.pauseDone,
                      message: next ? INVOICE_REPEAT.resumeDetail : INVOICE_REPEAT.pauseDetail,
                    })}
                  />
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {repeat.invoiceId ? (
                <Link
                  href={`/invoices/${repeat.invoiceId}`}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline"
                >
                  {repeat.invoiceNumber ?? INVOICE_REPEAT.openInvoice}
                </Link>
              ) : null}
              {repeat.contactId ? (
                <Link
                  href={`/contacts/${repeat.contactId}`}
                  className="inline-flex min-h-11 items-center text-sm text-muted underline-offset-2 hover:underline"
                >
                  {INVOICE_REPEAT.openClient}
                </Link>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
