import { Building2, UserRound } from "lucide-react";
import { LinkedRecordLink } from "@/components/shared/LinkedRecord";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type { QuoteDetail } from "@/lib/quotes-words";
import {
  QUOTE_DETAIL_EMPTY,
  QUOTE_STATUS_TONE,
  quoteTotalWords,
  validUntilWords,
} from "@/lib/quotes-words";

type QuoteHeaderData = Pick<
  QuoteDetail,
  | "number"
  | "title"
  | "status"
  | "statusWords"
  | "validUntil"
  | "totalCents"
  | "contactId"
  | "contactName"
  | "companyId"
  | "companyName"
>;

export function QuoteHeaderCard({
  quote,
  currency,
}: {
  quote: QuoteHeaderData;
  currency: string | null;
}) {
  const contactHref =
    quote.contactId && quote.contactName ? `/contacts/${quote.contactId}` : null;
  const companyHref =
    quote.companyId && quote.companyName ? `/companies/${quote.companyId}` : null;

  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold wrap-anywhere text-ink">{quote.number}</h1>
            <p className="mt-0.5 text-sm wrap-anywhere text-ink">{quote.title}</p>
            <p className="mt-0.5 text-xs text-muted">{validUntilWords(quote.validUntil)}</p>
          </div>
          <Badge tone={QUOTE_STATUS_TONE[quote.status]}>{quote.statusWords}</Badge>
        </div>

        <dl className="border-t border-hairline pt-3">
          <div className="min-w-0">
            <dt className="text-xs text-muted">Total</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums wrap-anywhere text-ink">
              {quoteTotalWords(quote.totalCents, currency)}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 border-t border-hairline pt-3">
          <LinkedRecordLink
            label="Contact"
            href={contactHref}
            icon={<UserRound className="size-4" />}
          >
            {contactHref ? (quote.contactName ?? "") : QUOTE_DETAIL_EMPTY.contact}
          </LinkedRecordLink>
          <LinkedRecordLink
            label="Company"
            href={companyHref}
            icon={<Building2 className="size-4" />}
          >
            {companyHref ? (quote.companyName ?? "") : QUOTE_DETAIL_EMPTY.company}
          </LinkedRecordLink>
        </div>
      </CardBody>
    </Card>
  );
}
