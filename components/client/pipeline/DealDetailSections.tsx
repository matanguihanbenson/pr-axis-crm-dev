import { FileText, History, ReceiptText } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { LinkedInvoiceList, LinkedQuoteList } from "@/components/shared/LinkedRecordLists";
import { DEAL_LINKED_EMPTY } from "@/lib/db/opportunities";
import type { DealOverview } from "@/lib/db/deal-overview";
import { formatDateTime } from "@/lib/utils/format";

export function DealDetailSections({
  data,
  timeZone,
}: {
  data: DealOverview;
  timeZone: string;
}) {
  return (
    <>
      <Card>
        <CardHeader
          title="Stage history"
          icon={<History className="size-4" aria-hidden />}
          description="Stage changes, newest first. The person comes from the deal activity row."
        />
        <CardBody className="border-t border-hairline">
          {data.stageHistory.length === 0 ? (
            <EmptyState compact icon={History} title={DEAL_LINKED_EMPTY.stageHistory} />
          ) : (
            <ul className="divide-y divide-hairline">
              {data.stageHistory.map((change) => (
                <li key={change.id} className="min-h-11 py-2">
                  <p className="text-sm text-ink">
                    {change.from
                      ? `Moved from ${change.from} to ${change.to}`
                      : `Moved to ${change.to}`}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs tabular-nums text-muted">
                    <span>By {change.actorName}</span>
                    <span aria-hidden>·</span>
                    <time dateTime={change.at}>{formatDateTime(change.at, timeZone)}</time>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {data.showQuotes ? (
        <Card>
          <CardHeader
            title="Quotes"
            icon={<FileText className="size-4" aria-hidden />}
            description="Quotes for this deal's contact. Read only."
          />
          <CardBody className="border-t border-hairline">
            <LinkedQuoteList
              quotes={data.quotes}
              emptyLine={DEAL_LINKED_EMPTY.quotes}
              timeZone={timeZone}
              showDate
            />
          </CardBody>
        </Card>
      ) : null}

      {data.showInvoices ? (
        <Card>
          <CardHeader
            title="Invoices"
            icon={<ReceiptText className="size-4" aria-hidden />}
            description="Invoices for this deal's contact or company. Read only."
          />
          <CardBody className="border-t border-hairline">
            <LinkedInvoiceList
              invoices={data.invoices}
              emptyLine={DEAL_LINKED_EMPTY.invoices}
              timeZone={timeZone}
              showDate
            />
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
