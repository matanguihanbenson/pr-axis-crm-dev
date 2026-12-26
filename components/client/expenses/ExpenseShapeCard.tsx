import Link from "next/link";
import { PieChart } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  EXPENSE_SHAPE,
  EXPENSE_SHAPE_RANGE_LABEL,
  expenseShapeWords,
  type ExpenseShape,
  type ExpenseShapeRange,
} from "@/lib/expense-shape";
import { invoiceMoneyWords } from "@/lib/invoice-words";

export function ExpenseShapeCard({
  shape,
  currency,
  range,
  compareWords,
}: {
  shape: ExpenseShape;
  currency: string | null;
  range: ExpenseShapeRange;
  compareWords: string | null;
}) {
  const money = (cents: number) => invoiceMoneyWords(cents, currency);
  const rangeItems = [
    { value: "this_month", label: "This month", href: "/expenses?filter=this-month", isActive: range === "this_month" },
    {
      value: "last_month",
      label: "Last month",
      href: "/expenses?range=last_month&filter=last-month",
      isActive: range === "last_month",
    },
  ];
  const categoryHref = (key: string) => {
    const params = new URLSearchParams();
    if (range === "last_month") params.set("range", "last_month");
    params.set("filter", range === "last_month" ? "last-month" : "this-month");
    if (key) params.set("category", key);
    return `/expenses?${params.toString()}`;
  };

  return (
    <Card>
      <CardHeader
        title={EXPENSE_SHAPE.title}
        icon={<PieChart className="size-4" aria-hidden />}
        description={EXPENSE_SHAPE.description}
        action={<ViewSwitcher label="Expense range" items={rangeItems} />}
      />
      <CardBody className="border-t border-hairline">
        {!currency ? (
          <EmptyState compact icon={PieChart} title={EXPENSE_SHAPE.noCurrency} />
        ) : shape.rows.length === 0 ? (
          <EmptyState compact icon={PieChart} title={EXPENSE_SHAPE.empty} />
        ) : (
          <>
            <p className="text-sm text-muted">
              {EXPENSE_SHAPE_RANGE_LABEL[range]}: {money(shape.totalCents)}
            </p>
            <ul className="mt-2 divide-y divide-hairline">
              {shape.rows.map((row) => (
                <li key={row.key || "none"}>
                  <Link
                    href={categoryHref(row.key)}
                    className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
                  >
                    <span className="min-w-0 wrap-anywhere">{row.label}</span>
                    <span className="shrink-0 tabular-nums text-ink">
                      {money(row.amountCents)} · {row.sharePercent}%
                    </span>
                  </Link>
                </li>
              ))}
              {shape.othersCount > 0 ? (
                <li>
                  <Link
                    href={categoryHref("")}
                    className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
                  >
                    <span className="min-w-0 wrap-anywhere">{EXPENSE_SHAPE.everyoneElse}</span>
                    <span className="shrink-0 tabular-nums text-ink">
                      {money(shape.othersCents)}
                    </span>
                  </Link>
                </li>
              ) : null}
            </ul>
            {compareWords ? (
              <p className="mt-2 text-sm tabular-nums text-muted">{compareWords}</p>
            ) : null}
          </>
        )}
        {shape.otherCurrencies.length > 0 ? (
          <p className="mt-2 text-xs text-muted">
            {shape.otherCurrencies.length === 1
              ? `Expenses in ${shape.otherCurrencies[0]} are not counted.`
              : `Expenses in ${shape.otherCurrencies.slice(0, -1).join(", ")} and ${shape.otherCurrencies.at(-1)} are not counted.`}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
