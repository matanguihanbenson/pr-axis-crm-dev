import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import type { MoneyThisMonth } from "@/lib/db/money-month";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { MONEY_THIS_MONTH } from "@/lib/money-month";

function MonthStrip({
  months,
  currency,
}: {
  months: MoneyThisMonth["months"];
  currency: string | null;
}) {
  const largest = Math.max(1, ...months.map((month) => month.paidCents));

  return (
    <figure aria-label={MONEY_THIS_MONTH.monthsLabel}>
      <div className="grid grid-cols-6 gap-1 sm:gap-2">
        {months.map((month) => {
          const percent =
            month.paidCents > 0
              ? Math.max(4, Math.round((month.paidCents / largest) * 100))
              : 0;
          const amountWords = invoiceMoneyWords(month.paidCents, currency);
          return (
            <div key={month.key} className="flex min-w-0 flex-col items-center gap-1">
              <div
                role="img"
                aria-label={`${month.label}: ${amountWords}`}
                className="flex h-16 w-full items-end overflow-hidden rounded-control bg-raised"
              >
                <div
                  className="w-full rounded-control bg-accent"
                  style={{ height: `${percent}%` }}
                />
              </div>
              <span aria-hidden className="text-xs text-muted">
                {month.label}
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

export function MoneyThisMonthCard({
  data,
  currency,
  className,
}: {
  data: MoneyThisMonth;
  currency: string | null;
  className?: string;
}) {
  const hasInvoices = data.hasInvoices;

  return (
    <Card className={className}>
      <CardHeader
        title={MONEY_THIS_MONTH.title}
        icon={<ReceiptText className="size-4" aria-hidden />}
        description={MONEY_THIS_MONTH.description}
        info={
          <InfoPopover
            title={MONEY_THIS_MONTH.infoTitle}
            label={MONEY_THIS_MONTH.title}
            body={MONEY_THIS_MONTH.infoBody}
            align="end"
          />
        }
        action={
          hasInvoices ? (
            <Button
              size="sm"
              variant="secondary"
              href="/invoices"
              className="touch-target min-h-11"
            >
              {MONEY_THIS_MONTH.invoices}
            </Button>
          ) : null
        }
      />
      <CardBody className="border-t border-hairline">
        {!hasInvoices ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-sm text-muted">{MONEY_THIS_MONTH.noInvoices}</p>
            <Link
              href="/invoices"
              className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline focus-visible:underline"
            >
              {MONEY_THIS_MONTH.openInvoices}
            </Link>
          </div>
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Stat
                label={MONEY_THIS_MONTH.invoiced}
                value={invoiceMoneyWords(data.invoicedCents, currency)}
              />
              <Stat
                label={MONEY_THIS_MONTH.paid}
                value={invoiceMoneyWords(data.paidCents, currency)}
              />
              <Stat
                label={MONEY_THIS_MONTH.stillOwed}
                value={invoiceMoneyWords(data.owedCents, currency)}
              />
            </dl>

            <section
              aria-label={MONEY_THIS_MONTH.nextUnpaid}
              className="mt-4 border-t border-hairline pt-4"
            >
              <h3 className="mb-2 text-xs font-semibold text-ink">
                {MONEY_THIS_MONTH.nextUnpaid}
              </h3>
              {data.rows.length > 0 ? (
                <ul className="divide-y divide-hairline border-t border-hairline">
                  {data.rows.map((row) => (
                    <li key={row.id}>
                      <Link
                        href={row.href}
                        className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-sm hover:text-accent"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-ink wrap-anywhere">
                            {row.customerName ?? MONEY_THIS_MONTH.noCustomer}
                          </span>
                          <span className="mt-0.5 block text-xs text-muted tabular-nums">
                            {row.dueWords}
                          </span>
                        </span>
                        <span className="shrink-0 font-medium tabular-nums text-ink">
                          {invoiceMoneyWords(row.owedCents, currency)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">{MONEY_THIS_MONTH.nothingUnpaid}</p>
              )}
            </section>

            <section
              aria-label={MONEY_THIS_MONTH.monthsLabel}
              className="mt-4 border-t border-hairline pt-4"
            >
              <h3 className="mb-3 text-xs font-semibold text-ink">
                {MONEY_THIS_MONTH.monthsLabel}
              </h3>
              <MonthStrip months={data.months} currency={currency} />
            </section>
          </>
        )}
      </CardBody>
    </Card>
  );
}
