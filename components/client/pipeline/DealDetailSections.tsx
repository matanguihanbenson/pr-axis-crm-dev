import Link from "next/link";
import { ArrowRight, FileText, History, ReceiptText } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import type { DealTimelineData } from "@/lib/db/deal-timeline";
import { DEAL_LINKED_EMPTY } from "@/lib/db/opportunities";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { quoteTotalWords } from "@/lib/quotes-words";
import { formatDateTime } from "@/lib/utils/format";

function Row({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
    >
      {children}
      <ArrowRight aria-hidden className="size-3.5 shrink-0" />
    </Link>
  );
}

function quoteTone(statusWords: string): "ok" | "danger" | "neutral" {
  if (statusWords === "Accepted") return "ok";
  if (statusWords === "Declined" || statusWords === "Expired") return "danger";
  return "neutral";
}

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
            {recentQuotes.length === 0 ? (
              <EmptyState compact icon={FileText} title={DEAL_LINKED_EMPTY.quotes} />
            ) : (
              <ul className="divide-y divide-hairline">
                {recentQuotes.map((quote) => (
                  <li key={quote.id}>
                    <Row href={quote.href}>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink">{quote.number}</span>
                          <Badge tone={quoteTone(quote.statusWords)}>{quote.statusWords}</Badge>
                        </span>
                        <span className="mt-0.5 block text-xs text-muted">
                          {quote.title} · {quoteTotalWords(quote.totalCents, quote.currency)}
                        </span>
                      </span>
                    </Row>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}

      {data.showInvoices ? (
        <Card>
          <CardHeader title="Invoices" icon={<ReceiptText className="size-4" aria-hidden />} />
          <CardBody className="border-t border-hairline">
            {recentInvoices.length === 0 ? (
              <EmptyState compact icon={ReceiptText} title={DEAL_LINKED_EMPTY.invoices} />
            ) : (
              <ul className="divide-y divide-hairline">
                {recentInvoices.map((invoice) => (
                  <li key={invoice.id}>
                    <Row href={invoice.href}>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink">{invoice.number}</span>
                          <Badge
                            tone={
                              invoice.overdue
                                ? "danger"
                                : invoice.stateWord === "Paid"
                                  ? "ok"
                                  : "neutral"
                            }
                          >
                            {invoice.stateWord}
                          </Badge>
                        </span>
                        <span className="mt-0.5 block text-xs tabular-nums text-muted">
                          {invoice.owedCents > 0
                            ? `${invoiceMoneyWords(invoice.owedCents, invoice.currency)} owed`
                            : "Nothing owed"}
                          {invoice.stateWord === "Paid" || invoice.stateWord === "Void"
                            ? ` · ${invoiceMoneyWords(invoice.totalCents, invoice.currency)} total`
                            : ""}
                        </span>
                      </span>
                    </Row>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
