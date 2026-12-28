import { InfoPopover } from "@/components/shared/InfoPopover";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import {
  TAX_SET_ASIDE_COPY,
  taxSetAsideCents,
} from "@/lib/tax-set-aside";

/** A guide for the owner: a share of the money that came in, set aside. */
export function TaxSetAsideCard({
  percent,
  receivedCents,
  currency,
}: {
  percent: number;
  receivedCents: number;
  currency: string | null;
}) {
  const putAsideCents = taxSetAsideCents(receivedCents, percent);
  return (
    <Card>
      <CardHeader
        title={TAX_SET_ASIDE_COPY.title}
        description={TAX_SET_ASIDE_COPY.description}
        info={
          <InfoPopover title={TAX_SET_ASIDE_COPY.infoTitle} body={TAX_SET_ASIDE_COPY.infoBody} />
        }
      />
      <CardBody className="space-y-1 border-t border-hairline">
        <p className="text-sm text-ink wrap-anywhere">
          {receivedCents === 0
            ? TAX_SET_ASIDE_COPY.empty
            : TAX_SET_ASIDE_COPY.line(
                invoiceMoneyWords(receivedCents, currency),
                invoiceMoneyWords(putAsideCents, currency),
                percent,
              )}
        </p>
        <p className="text-xs text-muted">{TAX_SET_ASIDE_COPY.guide}</p>
      </CardBody>
    </Card>
  );
}
