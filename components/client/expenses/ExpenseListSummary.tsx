import Link from "next/link";
import { Card, CardBody } from "@/components/ui/Card";
import {
  EXPENSE_STRIP,
  expenseCountWords,
  expenseRepeatWords,
  expenseStripHref,
  type ExpenseStripFilter,
  type ExpenseStripSummary,
} from "@/lib/expense-list";
import { formatMoney } from "@/lib/utils/money";

export function ExpenseListSummary({
  summary,
  currency = null,
  activeFilter = null,
}: {
  summary: ExpenseStripSummary;
  currency?: string | null;
  activeFilter?: ExpenseStripFilter | null;
}) {
  const tiles: Record<ExpenseStripFilter, { cents: number; detail: string | null }> = {
    "this-month": {
      cents: summary.thisMonthCents,
      detail: expenseCountWords(summary.thisMonthCount),
    },
    "last-month": { cents: summary.lastMonthCents, detail: null },
    "missing-receipt": { cents: summary.missingReceiptCents, detail: null },
    recurring: {
      cents: summary.recurringMonthlyCents,
      detail: expenseRepeatWords(summary.recurringCount),
    },
    "paid-and-unpaid": {
      cents: summary.paidAndUnpaidCents,
      detail: expenseCountWords(summary.paidAndUnpaidCount),
    },
  };
  return (
    <Card>
      <CardBody>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {EXPENSE_STRIP.map((item) => {
            const active = activeFilter === item.key;
            const tile = tiles[item.key];
            return (
              <Link
                key={item.key}
                href={expenseStripHref({ filter: item.key, active })}
                scroll={false}
                aria-current={active ? "true" : undefined}
                className={`flex min-h-11 min-w-0 flex-col justify-center gap-1 rounded-control border px-3 py-2 text-left no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active
                    ? "border-accent bg-accent/10 text-ink"
                    : "border-hairline bg-raised text-ink hover:bg-surface"
                }`}
              >
                <span className="text-xs font-medium wrap-anywhere text-muted">{item.label}</span>
                <span className="text-lg font-semibold tabular-nums wrap-anywhere text-ink">
                  {formatMoney(tile.cents / 100, currency)}
                </span>
                {tile.detail ? (
                  <span className="text-xs tabular-nums wrap-anywhere text-muted">{tile.detail}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </CardBody>
    </Card>
  );
}
