import Link from "next/link";
import { Wallet } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import type { MoneyAtAGlance } from "@/lib/db/money";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import {
  MONEY,
  daysLateWords,
  invoiceCountWords,
  pastDueAmountWords,
} from "@/lib/money-words";
import { formatDate } from "@/lib/utils/format";

export function MoneyCard({
  data,
  currency,
  className,
}: {
  data: MoneyAtAGlance;
  currency: string | null;
  className?: string;
}) {
  const hasDebt = data.owedCents > 0;

  return (
    <Card className={className}>
      <CardHeader
        title={MONEY.title}
        icon={<Wallet className="size-4" aria-hidden />}
        description="What customers still owe on sent invoices."
        info={
          <InfoPopover
            title={MONEY.infoTitle}
            label={MONEY.title}
            body={MONEY.infoBody}
            align="end"
          />
        }
        action={
          data.hasInvoices ? (
            <Button size="sm" variant="secondary" href="/invoices">
              {MONEY.invoices}
            </Button>
          ) : null
        }
      />
      <CardBody className="border-t border-hairline">
        {!hasDebt ? (
          <EmptyState
            compact
            icon={Wallet}
            title={data.hasInvoices ? MONEY.nothingUnpaid : MONEY.noInvoices}
            action={
              <Button size="sm" variant="secondary" href="/quotes?status=accepted">
                {MONEY.sendInvoice}
              </Button>
            }
          />
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat
                label={MONEY.stillOwed}
                value={invoiceMoneyWords(data.owedCents, currency)}
              />
              <Stat
                label={MONEY.unpaidInvoices}
                value={data.owedCount.toLocaleString("en-US")}
              />
              <Stat
                label={MONEY.pastDue}
                value={pastDueAmountWords(data.pastDueCents, data.pastDueCount, currency)}
                info={
                  data.pastDueCount > 0 ? (
                    <span className="tabular-nums">· {invoiceCountWords(data.pastDueCount)}</span>
                  ) : undefined
                }
              />
              <Stat
                label={MONEY.paidLast30}
                value={invoiceMoneyWords(data.paidLast30Cents, currency)}
              />
            </dl>

            {data.rows.length > 0 ? (
              <ul
                aria-label="Unpaid invoices, oldest due day first"
                className="mt-4 divide-y divide-hairline border-t border-hairline"
              >
                {data.rows.map((row) => (
                  <li key={row.id}>
                    <Link
                      href={row.href}
                      className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-sm hover:text-accent"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-ink wrap-anywhere">
                          {row.customerName ?? MONEY.noCustomer}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <span className="tabular-nums">
                            Due {formatDate(row.dueDate, "UTC")}
                          </span>
                          {row.daysLate > 0 ? (
                            <Badge tone="warn">{daysLateWords(row.daysLate)}</Badge>
                          ) : null}
                        </span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums text-ink">
                        {invoiceMoneyWords(row.owedCents, currency)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
