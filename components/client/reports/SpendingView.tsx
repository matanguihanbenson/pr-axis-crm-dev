import Link from "next/link";
import { Receipt } from "lucide-react";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { invoiceTotalWords } from "@/lib/invoice-words";
import {
  SPENDING,
  SPENDING_STRETCHES,
  SPENDING_STRETCH_LABEL,
  type SpendingStretch,
  type SpendingSummary,
} from "@/lib/report-spending";

/** Where the money goes in one stretch, from the month and category totals. */
export function SpendingView({
  summary,
  stretch,
  currency,
  rangeSlug,
}: {
  summary: SpendingSummary;
  stretch: SpendingStretch;
  currency: string | null;
  rangeSlug: string;
}) {
  const money = (cents: number) => invoiceTotalWords(cents, currency);

  return (
    <Card>
      <CardHeader
        title={SPENDING.title}
        description={SPENDING.description}
        icon={<Receipt className="size-4" aria-hidden />}
        info={
          <InfoPopover
            title={SPENDING.title}
            body="This view adds the expenses you checked off as paid in the stretch you pick, in your business currency, and groups them by category, biggest first. The share is that category's amount as a whole percentage of everything you spent in the stretch. Each row opens Expenses filtered to that category and stretch. The change line names the biggest difference against the same stretch before. Expenses in another currency are not counted."
          />
        }
      />
      <CardBody className="space-y-3 border-t border-hairline">
        <ViewSwitcher
          label="Spending stretch"
          items={SPENDING_STRETCHES.map((key) => ({
            value: key,
            label: SPENDING_STRETCH_LABEL[key],
            href: `/reports?range=${rangeSlug}&view=spending&spend=${key}`,
            isActive: key === stretch,
          }))}
        />

        {summary.rows.length === 0 ? (
          <div className="space-y-2">
            <p className="text-sm text-muted">{SPENDING.empty}</p>
            <Link
              href="/expenses"
              className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline"
            >
              {SPENDING.add}
            </Link>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-hairline">
              {summary.rows.map((row) => (
                <li key={row.key || "none"}>
                  <Link
                    href={row.href}
                    className="flex min-h-11 items-center py-2 text-sm tabular-nums hover:text-accent"
                  >
                    <span className="min-w-0 wrap-anywhere">
                      {row.label} · {money(row.amountCents)} · {row.sharePercent}% of your spending
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {summary.change ? <p className="text-sm text-ink">{summary.change}</p> : null}
          </>
        )}

        {summary.quietLine ? (
          <p className="text-xs text-muted">{summary.quietLine}</p>
        ) : null}
      </CardBody>
    </Card>
  );
}
