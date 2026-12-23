import Link from "next/link";
import { Coins } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import type { Expense } from "@/lib/db/expenses";
import { EXPENSE_CATEGORY_LABEL } from "@/lib/expenses";
import { invoiceTotalWords } from "@/lib/invoice-words";
import { minutesWords } from "@/lib/invoice-time";
import { formatDate } from "@/lib/utils/format";
import {
  PROJECT_PROFIT,
  leftPerHourCents,
  type JobProfit,
} from "@/lib/projects";

export function ProjectProfitCard({
  profit,
  currency,
  expenses,
  totalMinutes,
  costsEnabled,
  expensesHref,
  invoicesHref,
  showMoreHref,
}: {
  profit: JobProfit;
  currency: string;
  expenses: Expense[];
  totalMinutes: number;
  costsEnabled: boolean;
  expensesHref: string;
  invoicesHref: string;
  showMoreHref: string | null;
}) {
  const leftWords = invoiceTotalWords(profit.leftCents, currency);
  const perHour = leftPerHourCents(profit.leftCents, totalMinutes);
  const numbers: Array<[string, string]> = [
    [PROJECT_PROFIT.invoiced, invoiceTotalWords(profit.invoicedCents, currency)],
    [PROJECT_PROFIT.paid, invoiceTotalWords(profit.paidCents, currency)],
  ];
  if (costsEnabled) {
    numbers.push([PROJECT_PROFIT.costs, invoiceTotalWords(profit.costsCents, currency)]);
    numbers.push([PROJECT_PROFIT.left, leftWords]);
  }

  return (
    <Card>
      <CardHeader
        title={PROJECT_PROFIT.title}
        icon={<Coins className="size-4" aria-hidden />}
        description={PROJECT_PROFIT.description}
      />
      <CardBody className="space-y-4 border-t border-hairline">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          {numbers.map(([label, words]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="mt-0.5 text-sm font-medium tabular-nums text-ink wrap-anywhere">
                {words}
              </dd>
            </div>
          ))}
        </dl>

        {costsEnabled ? (
          <p className="text-xs text-muted">{PROJECT_PROFIT.beforeHours}</p>
        ) : (
          <p className="text-xs text-muted">{PROJECT_PROFIT.costsOff}</p>
        )}

        <p className="text-sm text-ink">
          {totalMinutes > 0 && perHour !== null
            ? `${PROJECT_PROFIT.hoursLine(minutesWords(totalMinutes))} ${PROJECT_PROFIT.perHour(
                leftWords,
                minutesWords(totalMinutes),
                invoiceTotalWords(perHour, currency),
              )}`
            : PROJECT_PROFIT.noHours}
        </p>

        <div className="space-y-2">
          {!costsEnabled ? null : expenses.length === 0 ? (
            <p className="text-sm text-muted">
              {PROJECT_PROFIT.noCosts}{" "}
              <Link href={expensesHref} className="inline-flex min-h-11 items-center text-accent hover:underline">
                {PROJECT_PROFIT.openExpenses}
              </Link>
            </p>
          ) : (
            <ul className="divide-y divide-hairline">
              {expenses.map((expense) => (
                <li key={expense.id}>
                  <Link
                    href={expensesHref}
                    className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
                  >
                    <span className="min-w-0">
                      <span className="block text-xs tabular-nums text-muted">
                        {formatDate(expense.spentOn, "UTC")}
                      </span>
                      <span className="block truncate font-medium text-ink">{expense.paidTo}</span>
                      <span className="block text-xs text-muted">
                        {EXPENSE_CATEGORY_LABEL[expense.category]}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-medium tabular-nums text-ink">
                      {invoiceTotalWords(expense.amountCents, expense.currency)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {profit.otherCosts.length > 0 ? (
            <ul className="space-y-1">
              {profit.otherCosts.map((row) => (
                <li key={row.currency} className="text-xs text-muted">
                  {PROJECT_PROFIT.otherCosts(invoiceTotalWords(row.amountCents, row.currency), row.currency)}
                </li>
              ))}
            </ul>
          ) : null}
          {costsEnabled && showMoreHref ? (
            <Button href={showMoreHref} variant="secondary" size="sm">
              {PROJECT_PROFIT.showMore}
            </Button>
          ) : null}
        </div>

        {profit.invoicedCents === 0 && profit.paidCents === 0 ? (
          <p className="text-sm text-muted">
            {PROJECT_PROFIT.noInvoices}{" "}
            <Link href={invoicesHref} className="inline-flex min-h-11 items-center text-accent hover:underline">
              {PROJECT_PROFIT.openInvoices}
            </Link>
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
