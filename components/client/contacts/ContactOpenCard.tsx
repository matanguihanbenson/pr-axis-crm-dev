import Link from "next/link";
import { Inbox } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { InvoiceReminderSendButton } from "@/components/client/invoices/InvoiceReminderSendButton";
import { QuoteFollowUpButton } from "@/components/client/quotes/QuoteFollowUpButton";
import { CONTACT_OPEN } from "@/lib/contact-open";
import { otherCurrencyLine } from "@/lib/follow-up-nudges";
import type { OpenChaseData } from "@/lib/db/open-chase";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { chaseCountHeading } from "@/lib/report-chase";
import { daysLateWords } from "@/lib/report-owed";

/**
 * What one person still owes and what is still waiting on them, with the same
 * reminder actions the Follow-ups page and Reports use. The rows come from one
 * bounded read, and a snooze never hides a row here.
 */
export function ContactOpenCard({
  data,
  contactId,
  canWrite,
  canRemind,
  today,
  timeZone,
}: {
  data: OpenChaseData;
  contactId: string;
  canWrite: boolean;
  canRemind: boolean;
  today: string;
  timeZone: string;
}) {
  const nothing = data.invoiceCount === 0 && data.quoteCount === 0;
  const otherLine = otherCurrencyLine(data.otherCurrencies);
  const invoiceHref = `/invoices?contact=${contactId}`;
  const quoteHref = `/quotes?contact=${contactId}`;

  return (
    <section id="contact-open" aria-labelledby="contact-open-heading" className="mt-4 min-w-0">
      <Card>
        <CardHeader
          title={<span id="contact-open-heading">{CONTACT_OPEN.title}</span>}
          icon={<Inbox className="size-4" aria-hidden />}
          description={CONTACT_OPEN.description}
          info={
            <InfoPopover
              title={CONTACT_OPEN.title}
              label={CONTACT_OPEN.title}
              body="A late invoice is a sent invoice past its due day with money still owed. A waiting quote is a sent quote with no answer that has not ended. Each part shows the three oldest rows in your business currency, and a reminder can go out from the row."
              align="end"
            />
          }
        />
        <CardBody className="border-t border-hairline">
          {nothing ? (
            <EmptyState compact icon={Inbox} title={CONTACT_OPEN.empty} />
          ) : (
            <div className="space-y-4">
              <section>
                <h3 className="text-sm font-medium text-ink">
                  {chaseCountHeading(CONTACT_OPEN.invoices, data.invoiceCount)}
                </h3>
                {data.invoices.length === 0 ? (
                  <p className="mt-1 text-sm text-muted">{CONTACT_OPEN.emptyInvoices}</p>
                ) : (
                  <ul className="mt-1 divide-y divide-hairline">
                    {data.invoices.map((invoice) => (
                      <li key={invoice.id} className="py-2">
                        <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
                          <span className="min-w-0">
                            <Link
                              href={`/invoices/${invoice.id}`}
                              className="block min-h-11 truncate text-sm font-medium text-ink underline-offset-2 hover:underline"
                            >
                              {invoice.number}
                            </Link>
                            <span className="block text-xs tabular-nums text-muted">
                              {invoiceMoneyWords(invoice.owedCents, invoice.currency)} ·{" "}
                              {daysLateWords(invoice.daysLate)}
                            </span>
                          </span>
                          <InvoiceReminderSendButton
                            invoiceId={invoice.id}
                            canWrite={canWrite}
                            canRemind={canRemind}
                            contactId={invoice.contactId}
                            contactEmail={invoice.contactEmail}
                            currency={invoice.currency}
                            owedCents={invoice.owedCents}
                            timeZone={timeZone}
                            variant="row"
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="border-t border-hairline pt-4">
                <h3 className="text-sm font-medium text-ink">
                  {chaseCountHeading(CONTACT_OPEN.quotes, data.quoteCount)}
                </h3>
                {data.quotes.length === 0 ? (
                  <p className="mt-1 text-sm text-muted">{CONTACT_OPEN.emptyQuotes}</p>
                ) : (
                  <ul className="mt-1 divide-y divide-hairline">
                    {data.quotes.map((quote) => (
                      <li key={quote.id} className="py-2">
                        <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
                          <span className="min-w-0">
                            <Link
                              href={`/quotes/${quote.id}`}
                              className="block min-h-11 truncate text-sm font-medium text-ink underline-offset-2 hover:underline"
                            >
                              {quote.number}
                            </Link>
                            <span className="block text-xs tabular-nums text-muted">
                              {quote.amountWords} · {quote.waitWords}
                            </span>
                          </span>
                          <QuoteFollowUpButton
                            quoteId={quote.id}
                            variant="row"
                            number={quote.number}
                            contactEmail={quote.contactEmail}
                            lastChasedAt={quote.lastChasedAt}
                            canRemind={canRemind}
                            today={today}
                            timeZone={timeZone}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
          {otherLine ? <p className="mt-3 text-xs text-muted">{otherLine}</p> : null}
          {nothing ? null : (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-hairline pt-2">
              <Link
                href={invoiceHref}
                className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
              >
                Open invoices
              </Link>
              <Link
                href={quoteHref}
                className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
              >
                Open quotes
              </Link>
            </div>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
