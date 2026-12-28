import { InfoPopover } from "@/components/shared/InfoPopover";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { invoiceMoneyWords, invoiceTotalWords } from "@/lib/invoice-words";
import {
  TAX_SET_ASIDE_COPY,
  taxSetAsideCents,
  type TaxQuarterKey,
} from "@/lib/tax-set-aside";
import { otherCurrencyWords } from "@/lib/report-income";
import { Button } from "@/components/ui/Button";
import { TAX_PACK } from "@/lib/tax-pack";

export type TaxQuarterRow = {
  key: TaxQuarterKey;
  label: string;
  receivedCents: number;
  isCurrent: boolean;
};

/** A guide for the owner: a share of the money that came in, set aside. */
export function TaxSetAsideCard({
  percent,
  receivedCents,
  currency,
  quarters,
  otherCurrencies,
  downloadHref,
}: {
  percent: number;
  receivedCents: number;
  currency: string | null;
  quarters: TaxQuarterRow[];
  otherCurrencies: string[];
  downloadHref?: string;
}) {
  const putAsideCents = taxSetAsideCents(receivedCents, percent);
  const money = (cents: number) => invoiceTotalWords(cents, currency);
  const current = quarters.find((quarter) => quarter.isCurrent) ?? null;
  const foreign = otherCurrencyWords(otherCurrencies);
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
        {downloadHref ? (
          <Button href={downloadHref} variant="secondary" size="sm" className="mt-2 min-h-11">
            {TAX_PACK.button}
          </Button>
        ) : null}

        <div className="space-y-1 border-t border-hairline pt-3">
          <p className="text-sm text-ink wrap-anywhere">
            {current && current.receivedCents > 0
              ? TAX_SET_ASIDE_COPY.quarterHeadline(
                  money(current.receivedCents),
                  money(taxSetAsideCents(current.receivedCents, percent)),
                  percent,
                )
              : `No money received this quarter.`}
          </p>
          <p className="text-xs font-medium text-muted">{TAX_SET_ASIDE_COPY.quartersTitle}</p>
          <ul className="divide-y divide-hairline">
            {quarters.map((quarter) => (
              <li
                key={quarter.key}
                className="flex min-h-11 flex-col justify-center gap-1 py-2 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-ink">
                  <span className="wrap-anywhere">{quarter.label}</span>
                  {quarter.isCurrent ? (
                    <span className="text-xs text-muted">{TAX_SET_ASIDE_COPY.thisQuarter}</span>
                  ) : null}
                </span>
                <span className="shrink-0 tabular-nums text-ink">
                  {quarter.receivedCents > 0
                    ? `${money(quarter.receivedCents)} · ${TAX_SET_ASIDE_COPY.quarterLine(
                        percent,
                        money(taxSetAsideCents(quarter.receivedCents, percent)),
                      )}`
                    : TAX_SET_ASIDE_COPY.noQuarterMoney}
                </span>
              </li>
            ))}
          </ul>
          {foreign ? <p className="text-xs text-muted">{foreign}</p> : null}
        </div>
      </CardBody>
    </Card>
  );
}
