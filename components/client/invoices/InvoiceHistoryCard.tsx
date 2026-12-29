import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { INVOICE_TIMELINE, type CustomerInvoiceState } from "@/lib/invoice-words";
import type { InvoiceHistoryEntry } from "@/lib/invoice-history";
import { formatDayMonth } from "@/lib/utils/format";

const SHOWN = 6;

export function InvoiceTimelineLines({
  entries,
  timeZone,
  className = "",
}: {
  entries: InvoiceHistoryEntry[];
  timeZone: string;
  className?: string;
}) {
  return (
    <ul className={`divide-y divide-hairline ${className}`}>
      {entries.map((entry) => (
        <li key={entry.key} className="flex min-w-0 flex-wrap items-baseline gap-x-1 py-2 text-sm">
          <span className={entry.tone === "danger" ? "text-danger" : "text-ink"}>
            {entry.title}
          </span>
          <span className="tabular-nums text-muted">
            · {formatDayMonth(entry.at, timeZone)}
          </span>
          {entry.detail ? (
            <span className="min-w-0 wrap-anywhere text-muted">· {entry.detail}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function InvoiceHistoryCard({
  invoiceId,
  state,
  issueDate,
  entries,
  timeZone,
}: {
  invoiceId: string;
  state: CustomerInvoiceState;
  issueDate: string;
  entries: InvoiceHistoryEntry[];
  timeZone: string;
}) {
  const draft = state === "draft";
  const href = `/invoices/${invoiceId}/history`;

  return (
    <Card>
      <CardHeader
        title={INVOICE_TIMELINE.title}
        description={INVOICE_TIMELINE.description}
      />
      <CardBody className="space-y-2 border-t border-hairline">
        {draft ? (
          <>
            <p className="text-sm text-ink">
              {INVOICE_TIMELINE.draft}
              <span className="tabular-nums text-muted">
                {" "}
                · {formatDayMonth(issueDate, timeZone)}
              </span>
            </p>
            <p className="text-xs text-muted">{INVOICE_TIMELINE.draftNothing}</p>
          </>
        ) : entries.length === 0 ? (
          <p className="text-xs text-muted">{INVOICE_TIMELINE.draftNothing}</p>
        ) : (
          <>
            <InvoiceTimelineLines entries={entries.slice(0, SHOWN)} timeZone={timeZone} />
            {entries.length > SHOWN ? (
              <Button href={href} variant="secondary" size="sm" className="min-h-11">
                {INVOICE_TIMELINE.seeAll(entries.length)}
              </Button>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
