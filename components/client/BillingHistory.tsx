import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  BILLING_HISTORY_COPY,
  type BillingHistoryRow,
} from "@/lib/payments/billing-history";
import { formatDate } from "@/lib/utils/format";

export function BillingHistory({
  rows,
  timeZone,
}: {
  rows: BillingHistoryRow[];
  timeZone: string;
}) {
  return (
    <section aria-label={BILLING_HISTORY_COPY.title}>
      <Card>
        <CardHeader
          title={BILLING_HISTORY_COPY.title}
          description={BILLING_HISTORY_COPY.description}
          icon={<ReceiptText className="size-4" aria-hidden />}
        />
        <CardBody className="border-t border-hairline p-0">
          {rows.length === 0 ? (
            <div className="p-4">
              <EmptyState compact icon={ReceiptText} title={BILLING_HISTORY_COPY.empty} />
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">{row.item}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {formatDate(row.dateIso, timeZone)} · {row.amount} · {row.statusLabel}
                    </p>
                    {row.reference ? (
                      <p className="mt-0.5 text-xs tabular-nums text-muted">
                        {BILLING_HISTORY_COPY.reference} {row.reference}
                      </p>
                    ) : null}
                  </div>
                  {row.receiptHref ? (
                    <Link
                      href={row.receiptHref}
                      className="touch-target inline-flex items-center text-sm font-medium text-accent underline-offset-2 hover:underline"
                    >
                      {BILLING_HISTORY_COPY.openReceipt}
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
