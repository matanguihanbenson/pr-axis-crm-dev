import Link from "next/link";
import { Card, CardBody } from "@/components/ui/Card";
import {
  INVOICE_STRIP,
  invoiceCountWords,
  invoiceStripDraftBillLines,
  invoiceStripHref,
  invoiceStripMoneyValues,
  type InvoiceStripFilter,
  type InvoiceStripSummary,
} from "@/lib/invoice-list";

export function InvoicesListSummary({
  summary,
  currency = null,
  activeFilter = null,
  query = "",
  companyId,
  contactId,
}: {
  summary: InvoiceStripSummary;
  currency?: string | null;
  activeFilter?: InvoiceStripFilter | null;
  query?: string;
  companyId?: string;
  contactId?: string;
}) {
  const tiles: Record<InvoiceStripFilter, { values: string[]; details: string[] | null }> = {
    waiting: {
      values: invoiceStripMoneyValues(summary.waitingTotals, currency),
      details: [invoiceCountWords(summary.waitingCount)],
    },
    overdue: {
      values: invoiceStripMoneyValues(summary.overdueTotals, currency),
      details: [invoiceCountWords(summary.overdueCount)],
    },
    "paid-month": {
      values: invoiceStripMoneyValues(summary.paidMonthTotals, currency),
      details: null,
    },
    drafts: {
      values: [summary.draftCount.toLocaleString("en-US")],
      details: invoiceStripDraftBillLines(summary.draftTotals, currency),
    },
  };
  return (
    <Card>
      <CardBody>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {INVOICE_STRIP.map((item) => {
            const active = activeFilter === item.key;
            const tile = tiles[item.key];
            return (
              <Link
                key={item.key}
                href={invoiceStripHref({
                  filter: item.key,
                  active,
                  query,
                  companyId,
                  contactId,
                })}
                scroll={false}
                aria-current={active ? "true" : undefined}
                className={`flex min-h-11 min-w-0 flex-col justify-center gap-1 rounded-control border px-3 py-2 text-left no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active
                    ? "border-accent bg-accent/10 text-ink"
                    : "border-hairline bg-raised text-ink hover:bg-surface"
                }`}
              >
                <span className="text-xs font-medium wrap-anywhere text-muted">{item.label}</span>
                <span className="text-lg font-semibold tabular-nums wrap-anywhere text-ink">
                  {tile.values.map((value, index) => (
                    <span key={`${value}-${index}`} className="block">
                      {value}
                    </span>
                  ))}
                </span>
                {tile.details ? (
                  <span className="text-xs tabular-nums wrap-anywhere text-muted">
                    {tile.details.map((detail, index) => (
                      <span key={`${detail}-${index}`} className="block">
                        {detail}
                      </span>
                    ))}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </CardBody>
    </Card>
  );
}
