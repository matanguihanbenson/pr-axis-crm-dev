import Link from "next/link";
import { Card, CardBody } from "@/components/ui/Card";
import {
  QUOTE_LIST_EMPTY,
  QUOTE_STRIP,
  quoteStripHref,
  type QuoteListTotals,
  type QuoteStripFilter,
} from "@/lib/quote-list";
import { formatMoney } from "@/lib/utils/money";

export function QuoteListSummary({
  summary,
  currency = null,
  hasQuotes,
  activeFilter = null,
  query = "",
  companyId,
  contactId,
}: {
  summary: QuoteListTotals;
  currency?: string | null;
  hasQuotes?: boolean;
  activeFilter?: QuoteStripFilter | null;
  query?: string;
  companyId?: string;
  contactId?: string;
}) {
  const any = hasQuotes ?? summary.quoteCount > 0;
  const cents: Record<QuoteStripFilter, number> = {
    waiting: summary.waitingCents,
    "accepted-month": summary.acceptedMonthCents,
    "declined-expired-month": summary.declinedExpiredMonthCents,
    drafts: summary.draftCents,
  };
  return (
    <Card>
      <CardBody>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {QUOTE_STRIP.map((item) => {
            const active = activeFilter === item.key;
            return (
              <Link
                key={item.key}
                href={quoteStripHref({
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
                  {formatMoney(cents[item.key] / 100, currency)}
                </span>
              </Link>
            );
          })}
        </div>
        {!any ? <p className="mt-3 text-sm text-muted">{QUOTE_LIST_EMPTY.none}</p> : null}
      </CardBody>
    </Card>
  );
}
