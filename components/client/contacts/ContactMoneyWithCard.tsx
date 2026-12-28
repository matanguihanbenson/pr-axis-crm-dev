import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  MONEY_WITH,
  moneyWithAmounts,
  moneyWithSentence,
  type MoneyWithFacts,
} from "@/lib/contact-money-with";

/** The money between one client and the business, with both filtered lists. */
export function ContactMoneyWithCard({
  name,
  facts,
  currency,
  contactId,
}: {
  name: string;
  facts: MoneyWithFacts;
  currency: string | null;
  contactId: string;
}) {
  const amounts = moneyWithAmounts(facts, currency);
  const paymentsHref = `/payments?q=${encodeURIComponent(name)}`;

  return (
    <section
      id="contact-money-with"
      aria-labelledby="contact-money-with-heading"
      className="mt-4 min-w-0"
    >
      <Card>
        <CardHeader
          title={<span id="contact-money-with-heading">{MONEY_WITH.title(name)}</span>}
          icon={<Wallet className="size-4" aria-hidden />}
          description={MONEY_WITH.description}
        />
        <CardBody className="space-y-3 border-t border-hairline">
          {facts.hasInvoices ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="text-lg font-semibold tabular-nums text-ink">{amounts.received}</p>
                <p className="text-xs text-muted">{MONEY_WITH.receivedYear}</p>
              </div>
              <div>
                <p className="text-lg font-semibold tabular-nums text-ink">{amounts.owed}</p>
                <p className="text-xs text-muted">{MONEY_WITH.owedNow}</p>
                {facts.oldestDaysLate !== null ? (
                  <p className="mt-0.5 text-xs text-muted">
                    {MONEY_WITH.oldest(facts.oldestDaysLate)}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
          {amounts.lastPayment ? (
            <p className="text-sm text-muted tabular-nums">{amounts.lastPayment}</p>
          ) : null}
          <p className="text-sm text-ink wrap-anywhere">{moneyWithSentence(name, facts)}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              href={`/invoices?contact=${contactId}`}
              className="touch-target min-h-11"
            >
              {MONEY_WITH.invoicesLink}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              href={paymentsHref}
              className="touch-target min-h-11"
            >
              {MONEY_WITH.paymentsLink}
            </Button>
          </div>
        </CardBody>
      </Card>
    </section>
  );
}
