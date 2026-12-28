import Link from "next/link";
import { Wallet } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import {
  DASHBOARD_MONTH_MONEY,
  dashboardMonthMoneyWords,
  type DashboardMonthOldest,
} from "@/lib/dashboard-month-money";
import type { ReportMoneyTotals } from "@/lib/report-money";
import { cn } from "@/lib/utils/cn";

function CardLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:underline"
    >
      {children}
    </Link>
  );
}

export function DashboardMonthMoneyCard({
  rows,
  owedCents,
  oldest,
  currency,
  className,
}: {
  rows: ReadonlyArray<ReportMoneyTotals>;
  owedCents: number;
  oldest: DashboardMonthOldest | null;
  currency: string | null;
  className?: string;
}) {
  const words = dashboardMonthMoneyWords({ rows, owedCents, oldest, currency });

  return (
    <Card className={cn("rounded-control", className)}>
      <CardHeader
        title={DASHBOARD_MONTH_MONEY.title}
        icon={<Wallet className="size-4" aria-hidden />}
        description={DASHBOARD_MONTH_MONEY.description}
        info={
          <InfoPopover
            title={DASHBOARD_MONTH_MONEY.infoTitle}
            label={DASHBOARD_MONTH_MONEY.title}
            body={DASHBOARD_MONTH_MONEY.infoBody}
            align="end"
          />
        }
      />
      <CardBody className="border-t border-hairline">
        {words.emptyLine ? (
          <p className="text-sm text-muted">{words.emptyLine}</p>
        ) : (
          <ul className="flex flex-wrap gap-x-8 gap-y-2">
            {words.inLine ? (
              <li className="min-w-0 text-sm font-medium tabular-nums wrap-anywhere text-ink">
                {words.inLine}
              </li>
            ) : null}
            {words.backLine ? (
              <li className="min-w-0 text-sm font-medium tabular-nums wrap-anywhere text-ink">
                {words.backLine}
              </li>
            ) : null}
            {words.outLine ? (
              <li className="min-w-0 text-sm font-medium tabular-nums wrap-anywhere text-ink">
                {words.outLine}
              </li>
            ) : null}
          </ul>
        )}

        {words.owedLine ? (
          <div className={cn("min-w-0", (words.emptyLine || words.outLine) && "mt-3")}>
            <p className="text-sm font-medium tabular-nums wrap-anywhere text-ink">
              {words.owedLine}
            </p>
            {words.oldestLine ? (
              <p className="mt-0.5 text-xs wrap-anywhere text-muted">{words.oldestLine}</p>
            ) : null}
          </div>
        ) : null}

        {words.monthLine ? (
          <p className="mt-3 text-sm font-medium wrap-anywhere text-ink">{words.monthLine}</p>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-x-4">
          <CardLink href={DASHBOARD_MONTH_MONEY.reportsHref}>
            {DASHBOARD_MONTH_MONEY.reportsLink}
          </CardLink>
          <CardLink href={DASHBOARD_MONTH_MONEY.owedHref}>
            {DASHBOARD_MONTH_MONEY.owedLink}
          </CardLink>
        </div>
      </CardBody>
    </Card>
  );
}
