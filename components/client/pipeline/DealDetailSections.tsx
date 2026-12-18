import { FileText, History, ReceiptText } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { LinkedInvoiceList, LinkedQuoteList } from "@/components/shared/LinkedRecordLists";
import type { DealTimelineData } from "@/lib/db/deal-timeline";
import { DEAL_LINKED_EMPTY } from "@/lib/db/opportunities";
import { formatDateTime } from "@/lib/utils/format";

export function DealDetailSections({
  data,
  timeZone,
}: {
  data: DealTimelineData;
  timeZone: string;
}) {
  const recentQuotes = data.quotes.slice(0, 5);
  const recentInvoices = data.invoices.slice(0, 5);
  const recentStages = data.stageHistory.slice(0, 5);

  return (
    <>
      <Card>
        <CardHeader
          title="Stage history"
          icon={<History className="size-4" aria-hidden />}
          description="Stage changes, newest first."
        />
        <CardBody className="border-t border-hairline">
          {recentStages.length === 0 ? (
            <EmptyState compact icon={History} title={DEAL_LINKED_EMPTY.stageHistory} />
          ) : (
            <ul className="divide-y divide-hairline">
              {recentStages.map((change) => (
                <li key={change.id} className="py-2">
                  <p className="text-sm text-ink">
                    {change.from
                      ? `Moved from ${change.from} to ${change.to}`
                      : `Moved to ${change.to}`}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {formatDateTime(change.at, timeZone)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {data.showQuotes ? (
        <Card>
          <CardHeader title="Quotes" icon={<FileText className="size-4" aria-hidden />} />
          <CardBody className="border-t border-hairline">
            <LinkedQuoteList quotes={recentQuotes} emptyLine={DEAL_LINKED_EMPTY.quotes} />
          </CardBody>
        </Card>
      ) : null}

      {data.showInvoices ? (
        <Card>
          <CardHeader title="Invoices" icon={<ReceiptText className="size-4" aria-hidden />} />
          <CardBody className="border-t border-hairline">
            <LinkedInvoiceList invoices={recentInvoices} emptyLine={DEAL_LINKED_EMPTY.invoices} />
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
