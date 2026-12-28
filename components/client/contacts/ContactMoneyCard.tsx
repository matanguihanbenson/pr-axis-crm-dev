import Link from "next/link";
import { Wallet } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import {
  CONTACT_MONEY_COPY,
  contactMoneyDayWords,
  contactMoneyHref,
  contactMoneyInvoiceCount,
  type ContactMoneyData,
} from "@/lib/contact-money";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { formatMoney } from "@/lib/utils/money";
import { CONTACT_STATEMENT } from "@/lib/contact-statement";

export function ContactMoneyCard({
  data,
  contactId,
}: {
  data: ContactMoneyData;
  contactId: string;
}) {
  const invoiceHref = `/invoices?contact=${contactId}`;
  const currency = data.currency;

  return (
    <section id="contact-money" aria-labelledby="contact-money-heading" className="mt-4 min-w-0">
      <Card>
        <CardHeader
          title={<span id="contact-money-heading">{CONTACT_MONEY_COPY.title}</span>}
          icon={<Wallet className="size-4" aria-hidden />}
          description={CONTACT_MONEY_COPY.description}
          info={
            <InfoPopover
              title={CONTACT_MONEY_COPY.infoTitle}
              label={CONTACT_MONEY_COPY.title}
              body={CONTACT_MONEY_COPY.infoBody}
              align="end"
            />
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              {data.hasInvoices ? (
                <Button
                  size="sm"
                  variant="secondary"
                  href={invoiceHref}
                  className="touch-target min-h-11"
                >
                  {CONTACT_MONEY_COPY.invoices}
                </Button>
              ) : null}
              {!data.hasInvoices ? (
                <Button
                  size="sm"
                  variant="secondary"
                  href={`/contacts/${contactId}/statement`}
                  className="touch-target min-h-11"
                >
                  {CONTACT_STATEMENT.open}
                </Button>
              ) : null}
            </div>
          }
        />
        <CardBody flush className="border-t border-hairline">
          {!data.hasInvoices ? (
            <div className="p-4">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="text-sm text-muted">{CONTACT_MONEY_COPY.empty}</p>
                <Link
                  href={invoiceHref}
                  className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline focus-visible:underline"
                >
                  {CONTACT_MONEY_COPY.openInvoices}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <dl className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-3">
                <Stat
                  label={CONTACT_MONEY_COPY.invoiced}
                  value={invoiceMoneyWords(data.invoicedCents, currency)}
                  labelClassName="min-h-11"
                />
                <Stat
                  label={CONTACT_MONEY_COPY.paid}
                  value={
                    <>
                      {invoiceMoneyWords(data.paidCents, currency)}
                      {data.refundedCents > 0 ? (
                        <span className="mt-0.5 block text-xs font-normal text-muted tabular-nums">
                          {`${formatMoney(data.refundedCents / 100, currency)} ${CONTACT_MONEY_COPY.refunded}`}
                        </span>
                      ) : null}
                    </>
                  }
                  labelClassName="min-h-11"
                />
                <Stat
                  label={CONTACT_MONEY_COPY.stillOwed}
                  value={invoiceMoneyWords(data.owedCents, currency)}
                  labelClassName="min-h-11"
                  labelAction={
                    <Link
                      href={`/contacts/${contactId}/statement`}
                      className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline focus-visible:underline"
                    >
                      {CONTACT_STATEMENT.open}
                    </Link>
                  }
                />
              </dl>

              <p className="border-t border-hairline px-4 py-3 text-sm text-muted">
                {data.addedOn ? (
                  <>
                    <time dateTime={data.addedOn}>
                      {CONTACT_MONEY_COPY.added} {contactMoneyDayWords(data.addedOn)}
                    </time>
                    {" · "}
                  </>
                ) : null}
                {data.firstInvoicedOn ? (
                  <>
                    <time dateTime={data.firstInvoicedOn}>
                      {CONTACT_MONEY_COPY.firstInvoiced}{" "}
                      {contactMoneyDayWords(data.firstInvoicedOn)}
                    </time>
                    {" · "}
                  </>
                ) : null}
                <span>{contactMoneyInvoiceCount(data.totalInvoices)}</span>
                {" · "}
                {data.lastPaymentOn ? (
                  <time dateTime={data.lastPaymentOn}>
                    {CONTACT_MONEY_COPY.lastPayment}{" "}
                    {contactMoneyDayWords(data.lastPaymentOn)}
                  </time>
                ) : (
                  <span>{CONTACT_MONEY_COPY.noPayment}</span>
                )}
              </p>

              <ul
                aria-label={`${CONTACT_MONEY_COPY.invoices}, newest first`}
                className="divide-y divide-hairline border-t border-hairline"
              >
                {data.rows.map((invoice) => (
                  <li key={invoice.id}>
                    <Link
                      href={invoice.href}
                      className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 py-2 text-sm hover:text-accent"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium tabular-nums text-ink wrap-anywhere">
                            {invoice.number}
                          </span>
                          <Badge tone={invoice.tone}>{invoice.stateWords}</Badge>
                        </span>
                        <span className="mt-0.5 block text-xs tabular-nums text-muted">
                          {invoice.dueWords}
                        </span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums text-ink">
                        {invoiceMoneyWords(invoice.amountCents, currency)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>

              {data.hasMore ? (
                <div className="border-t border-hairline px-4 py-1">
                  <Link
                    href={contactMoneyHref(contactId, data.page + 1)}
                    className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
                  >
                    {CONTACT_MONEY_COPY.showMore}
                  </Link>
                </div>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
