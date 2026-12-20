import { Card, CardBody, Stat } from "@/components/ui/Card";
import { QUOTE_LIST_EMPTY, type QuoteListTotals } from "@/lib/quote-list";
import { formatMoney } from "@/lib/utils/money";

export function QuoteListSummary({
  summary,
  currency = null,
  hasQuotes,
}: {
  summary: QuoteListTotals;
  currency?: string | null;
  hasQuotes?: boolean;
}) {
  const any = hasQuotes ?? summary.quoteCount > 0;
  return (
    <Card>
      <CardBody>
        {!any ? (
          <p className="text-sm text-muted">{QUOTE_LIST_EMPTY.none}</p>
        ) : (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
            <Stat
              label="Waiting on an answer"
              value={formatMoney(summary.waitingCents / 100, currency)}
            />
            <Stat label="Quotes waiting" value={summary.waitingCount} />
            <Stat
              label="Total accepted"
              value={formatMoney(summary.acceptedCents / 100, currency)}
            />
          </dl>
        )}
      </CardBody>
    </Card>
  );
}
