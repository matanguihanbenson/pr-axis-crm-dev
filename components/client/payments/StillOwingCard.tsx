import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { INVOICE_LIST_EMPTY } from "@/lib/invoice-list";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { daysLateWords, MONEY } from "@/lib/money-words";
import {
  PAYMENT_OVERDUE_COPY,
  PAYMENT_STRIP_COPY,
  paymentOverdueLine,
  type PaymentOverdueBlock,
} from "@/lib/payment-list";
import { formatDate } from "@/lib/utils/format";

/** The oldest overdue invoices, from the shared money reader, each linked to its invoice. */
export function StillOwingCard({
  overdue,
  currency,
  showMoney = true,
}: {
  overdue: PaymentOverdueBlock | null;
  currency: string | null;
  showMoney?: boolean;
}) {
  const description = !showMoney
    ? PAYMENT_STRIP_COPY.hiddenMoney
    : overdue === null
      ? PAYMENT_STRIP_COPY.couldNotLoad
      : overdue.count === 0
        ? INVOICE_LIST_EMPTY.overdue
        : paymentOverdueLine(overdue.count, overdue.totalCents, currency);

  return (
    <Card>
      <CardHeader title={PAYMENT_OVERDUE_COPY.title} description={description} />
      {showMoney && overdue && overdue.rows.length > 0 ? (
        <CardBody flush className="border-t border-hairline">
          <ul aria-label="Oldest overdue invoices" className="divide-y divide-hairline">
            {overdue.rows.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/invoices/${row.id}`}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-4 py-2 text-sm hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="font-medium tabular-nums text-ink">{row.number}</span>
                      <span className="text-muted wrap-anywhere">
                        {row.customerName ?? MONEY.noCustomer}
                      </span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-xs text-muted">
                      <span className="tabular-nums">
                        Due {formatDate(row.dueDate, "UTC")}
                      </span>
                      <span aria-hidden>·</span>
                      <span>{daysLateWords(row.daysLate)}</span>
                    </span>
                  </span>
                  <span className="shrink-0 font-medium tabular-nums text-ink">
                    {invoiceMoneyWords(row.owedCents, currency)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </CardBody>
      ) : null}
    </Card>
  );
}
