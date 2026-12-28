import Link from "next/link";
import { Receipt } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { invoiceTotalWords } from "@/lib/invoice-words";
import {
  REPORT_EXPENSE_CATEGORIES,
  otherExpenseCurrencyWords,
  type ExpenseCategorySummary,
} from "@/lib/report-expense-categories";

/** The 90 day spending shape on Reports, in the business currency. */
export function ExpenseCategoriesCard({
  data,
  currency,
}: {
  data: ExpenseCategorySummary;
  currency: string | null;
}) {
  const money = (cents: number) => invoiceTotalWords(cents, currency);
  const otherCurrencies = otherExpenseCurrencyWords(data.otherCurrencies);

  return (
    <Card>
      <CardHeader
        title={REPORT_EXPENSE_CATEGORIES.title}
        description={REPORT_EXPENSE_CATEGORIES.description}
        icon={<Receipt className="size-4" aria-hidden />}
        info={
          <InfoPopover
            title={REPORT_EXPENSE_CATEGORIES.infoTitle}
            body={REPORT_EXPENSE_CATEGORIES.infoBody}
          />
        }
      />
      <CardBody className="border-t border-hairline">
        {data.rows.length === 0 ? (
          <EmptyState
            compact
            icon={Receipt}
            title={REPORT_EXPENSE_CATEGORIES.empty}
            action={
              <Link
                href="/expenses"
                className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline"
              >
                {REPORT_EXPENSE_CATEGORIES.expensesLink}
              </Link>
            }
          />
        ) : (
          <>
            <p className="text-sm text-ink wrap-anywhere">{data.headline}</p>
            <ul className="mt-2 divide-y divide-hairline">
              {data.rows.map((row) => (
                <li key={row.key || "none"}>
                  <Link
                    href={row.href}
                    className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
                  >
                    <span className="min-w-0 wrap-anywhere">{row.label}</span>
                    <span className="shrink-0 tabular-nums text-ink">
                      {money(row.amountCents)} · {row.sharePercent}%
                    </span>
                  </Link>
                </li>
              ))}
              {data.othersCount > 0 ? (
                <li>
                  <Link
                    href="/expenses"
                    className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
                  >
                    <span className="min-w-0 wrap-anywhere">{REPORT_EXPENSE_CATEGORIES.other}</span>
                    <span className="shrink-0 tabular-nums text-ink">{money(data.othersCents)}</span>
                  </Link>
                </li>
              ) : null}
            </ul>
          </>
        )}
        {otherCurrencies ? <p className="mt-2 text-xs text-muted">{otherCurrencies}</p> : null}
      </CardBody>
    </Card>
  );
}
