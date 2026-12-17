import type { Metadata } from "next";
import {
  ChartColumn,
  CircleAlert,
  CircleDollarSign,
  CreditCard,
  RefreshCw,
  Store,
  TrendingDown,
  Wallet,
} from "lucide-react";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import { ReportsLineChart } from "@/components/admin/ReportsLineChart";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { FactList } from "@/components/shared/FactList";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { getAdminSession } from "@/lib/auth/session";
import { getAdminReportData } from "@/lib/db/admin-reports";
import {
  ADMIN_REPORT_RANGES,
  NOT_TRACKED,
  adminReportRange,
  churnMonthLine,
  currencyCodes,
  formatAmount,
  formatCents,
  formatChurnRate,
  parseAdminReportRange,
  recurringRevenue,
  sixMonthChurn,
  type AdminReportRangeKey,
} from "@/lib/reports/admin-reports";
import { formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Reports" };

const RANGE_TITLES: Record<AdminReportRangeKey, string> = {
  this_month: "This month",
  last_month: "Last month",
  last_6_months: "Last 6 months",
};

function moneyTitle(key: AdminReportRangeKey): string {
  if (key === "last_month") return "Money last month and the month before";
  if (key === "last_6_months") return "Money in the last 6 months and the 6 months before";
  return "Money this month and last month";
}

type MoneyRow = {
  metric: string;
  selected: string;
  previous: string;
};

type PlanChangeRow = {
  change: string;
  count: string;
  dates: string;
};

type RecurringRow = ReturnType<typeof recurringRevenue>["rows"][number];

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const params = await searchParams;
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  const key = parseAdminReportRange(params.range);
  const result = await getAdminReportData(key);
  if (!result.ok) {
    return (
      <>
        <PageHeader
          title="Reports"
          description="Totals only. This page shows counts, money and status for the platform. It never shows client contacts, messages, notes or record content."
          breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Reports" }]}
        />
        <AdminPageFailure error={result.error} />
      </>
    );
  }

  const { range, totals, prices, fees, churn } = result.data;
  const currencies = currencyCodes(totals.period.paid, totals.previous.paid);
  const feeCell = (
    side: "period" | "previous",
    currency: string,
    field: "feeCents" | "keptCents",
  ): string => {
    const summary = fees[side][currency];
    if (!summary) return formatCents(0, currency);
    return formatCents(summary[field], currency);
  };
  const moneyRows: MoneyRow[] = [
    ...currencies.map((currency) => ({
      metric: `Money in (${currency})`,
      selected: formatCents(totals.period.paid[currency] ?? 0, currency),
      previous: formatCents(totals.previous.paid[currency] ?? 0, currency),
    })),
    ...currencies.flatMap((currency) => [
      {
        metric: `Payment fees we paid (${currency})`,
        selected: feeCell("period", currency, "feeCents"),
        previous: feeCell("previous", currency, "feeCents"),
      },
      {
        metric: `Money kept (${currency})`,
        selected: feeCell("period", currency, "keptCents"),
        previous: feeCell("previous", currency, "keptCents"),
      },
    ]),
  ];
  const moneyColumns: Column<MoneyRow>[] = [
    { key: "metric", header: "Money", render: (row) => row.metric },
    {
      key: "selected",
      header: range.selectedLabel,
      render: (row) => row.selected,
      numeric: true,
    },
    {
      key: "previous",
      header: range.previousLabel,
      render: (row) => row.previous,
      numeric: true,
    },
  ];

  const recurring = recurringRevenue(totals.plans, prices);
  const recurringColumns: Column<RecurringRow>[] = [
    { key: "plan", header: "Plan", render: (row) => row.label },
    {
      key: "accounts",
      header: "Active accounts",
      render: (row) => row.count,
      numeric: true,
    },
    {
      key: "priceUsd",
      header: "Monthly price (USD)",
      render: (row) =>
        row.priceCents === null ? NOT_TRACKED : formatCents(row.priceCents, "USD"),
      numeric: true,
    },
    {
      key: "pricePhp",
      header: "Monthly price (PHP)",
      render: (row) =>
        row.pricePhpCentavos === null ? NOT_TRACKED : formatCents(row.pricePhpCentavos, "PHP"),
      numeric: true,
    },
    {
      key: "mrrUsd",
      header: "Monthly recurring revenue (USD)",
      render: (row) => formatCents(row.mrrCents, "USD"),
      numeric: true,
    },
    {
      key: "mrrPhp",
      header: "Monthly recurring revenue (PHP)",
      render: (row) => formatCents(row.mrrPhpCentavos, "PHP"),
      numeric: true,
    },
  ];

  const upgrades = totals.period.upgrades.filter((upgrade) => upgrade.plan === "full_automate");
  const planChangeRows: PlanChangeRow[] = [
    {
      change: "Upgraded Growth to Agency",
      count: String(upgrades.length),
      dates: upgrades.length
        ? upgrades.map((upgrade) => formatDate(upgrade.paidAt)).join(", ")
        : "None in this range",
    },
    {
      change: "Dropped to a lower paid plan",
      count: NOT_TRACKED,
      dates: NOT_TRACKED,
    },
    {
      change: "Cancelled",
      count: NOT_TRACKED,
      dates: NOT_TRACKED,
    },
  ];
  const planChangeColumns: Column<PlanChangeRow>[] = [
    { key: "change", header: "Change", render: (row) => row.change },
    { key: "count", header: "Count", render: (row) => row.count, numeric: true },
    { key: "dates", header: "Dates", render: (row) => row.dates },
  ];

  const revenuePoints = totals.months.map((month) => {
    const rangeMonth = range.months.find((entry) => entry.key === month.key);
    return {
      key: month.key,
      label: rangeMonth?.fullLabel ?? month.key,
      shortLabel: rangeMonth?.shortLabel ?? month.key,
      value: month.paid.PHP ?? 0,
    };
  });
  const revenueTotal = revenuePoints.reduce((sum, point) => sum + point.value, 0);
  const selectedChurn = churn[churn.length - 1] ?? null;
  const sixChurn = sixMonthChurn(churn);
  const churnPoints = churn
    .filter((month) => month.ratePercent !== null)
    .map((month) => ({
      key: month.key,
      label: month.fullLabel,
      shortLabel: month.shortLabel,
      value: month.ratePercent ?? 0,
    }));
  const churnMissingNote = churn.some(
    (month) => month.reason === "no_base" || month.reason === "not_started",
  );

  return (
    <>
      <PageHeader
        title="Reports"
        description="Totals only. This page shows counts, money and status for the platform. It never shows client contacts, messages, notes or record content."
        info={
          <InfoPopover
            title="About reports"
            body="Every number on this page is a total from payment orders, active accounts and open slots. A number that cannot be read from stored data says Not tracked yet. The date range at the top changes every section below."
          />
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <ViewSwitcher
          label="Report date range"
          items={ADMIN_REPORT_RANGES.map((value) => ({
            value,
            label: RANGE_TITLES[value],
            href: `/admin/reports?range=${value}`,
            isActive: value === range.key,
          }))}
        />
        <p className="text-xs text-muted">
          Showing {range.selectedLabel}. Compared with {range.previousLabel}.
        </p>
      </div>

      <div className="grid min-w-0 gap-4">
        <Card>
          <CardHeader
            title={moneyTitle(range.key)}
            icon={<CircleDollarSign className="size-4" />}
            description="Money from paid payment orders, split by currency. No currency is converted."
          />
          <CardBody flush className="border-t border-hairline">
            <DataTable
              embedded
              columns={moneyColumns}
              rows={moneyRows}
              getRowKey={(row) => row.metric}
            />
          </CardBody>
          <CardBody className="border-t border-hairline text-xs leading-5 text-muted">
            Fees use the saved rate for each currency: a percent of each paid order plus a fixed fee
            per order. A missing rate shows Not tracked yet. No currency is converted.
          </CardBody>
        </Card>

        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Recurring revenue"
              icon={<RefreshCw className="size-4" />}
              description="Active accounts now, with prices read from system_settings. This is a current snapshot, not a historical one."
            />
            <CardBody flush className="border-t border-hairline">
              <DataTable
                embedded
                columns={recurringColumns}
                rows={recurring.rows}
                getRowKey={(row) => row.plan}
              />
            </CardBody>
            <CardBody className="border-t border-hairline">
              <dl className="grid gap-4 sm:grid-cols-3">
                <Stat label="Active paid accounts" value={recurring.paidAccounts} />
                <Stat
                  label="Monthly recurring revenue (USD)"
                  value={formatCents(recurring.totalCents, "USD")}
                />
                <Stat
                  label="Monthly recurring revenue (PHP)"
                  value={formatCents(recurring.totalPhpCentavos, "PHP")}
                />
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Plans changing"
              icon={<TrendingDown className="size-4" />}
              description="Paid plan changes in the selected range. Downgrades and cancellations have no saved history yet."
            />
            <CardBody flush className="border-t border-hairline">
              <DataTable
                embedded
                columns={planChangeColumns}
                rows={planChangeRows}
                getRowKey={(row) => row.change}
              />
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Churn"
            icon={<TrendingDown className="size-4" />}
            description="Churn rate is accounts lost in a month divided by the paying accounts saved at the start of that month."
          />
          <CardBody className="space-y-4 border-t border-hairline">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Stat
                label={range.key === "last_month" ? "Churn last month" : "Churn this month"}
                value={selectedChurn ? churnMonthLine(selectedChurn) : NOT_TRACKED}
              />
              <Stat label="Churn over the last 6 months" value={sixChurn.line} />
            </dl>
            {churnPoints.length === 0 ? (
              <EmptyState
                compact
                icon={ChartColumn}
                title="No churn rate to show yet"
                description="Churn needs the percent of paying accounts lost in a month and the number of paying accounts saved at the start of that month. The daily cleanup saves the count on the first day of each month."
              />
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Where they stop"
            icon={<CircleAlert className="size-4" />}
            description="How many businesses stop at each point in their paid life. These stages need lifecycle history the app does not store yet."
          />
          <CardBody className="border-t border-hairline">
            <FactList
              rows={[
                ["First month after free start", NOT_TRACKED],
                ["After the first renewal", NOT_TRACKED],
                ["After the second renewal", NOT_TRACKED],
                ["After a failed card", NOT_TRACKED],
              ]}
            />
          </CardBody>
        </Card>

        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Failed payments"
              icon={<CreditCard className="size-4" />}
              description="Orders that failed in the selected range, with the amount by currency."
            />
            <CardBody className="border-t border-hairline">
              <dl className="grid gap-4 sm:grid-cols-2">
                <Stat label="Failed payments" value={totals.period.failedCount} />
                <Stat label="Failed amount (PHP)" value={formatAmount(totals.period.failed, "PHP")} />
                <Stat label="Failed amount (USD)" value={formatAmount(totals.period.failed, "USD")} />
                <Stat label="Recovered in the 7-day grace period" value={NOT_TRACKED} />
              </dl>
              <p className="mt-4 text-xs leading-5 text-muted">
                Recovery in the grace period is not tracked yet: an order has no saved retry or
                renewal link.
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Slots and store"
              icon={<Wallet className="size-4" />}
              description="Paid business slots and open slots now. The active count is current, not filtered by the date range."
            />
            <CardBody className="border-t border-hairline">
              <dl className="grid gap-4 sm:grid-cols-2">
                <Stat label="Slots bought" value={totals.period.slotsBought} />
                <Stat label="Slots active now" value={totals.activeSlots} />
                <Stat label="Money from slots (PHP)" value={formatAmount(totals.period.slotsPaid, "PHP")} />
                <Stat label="Money from slots (USD)" value={formatAmount(totals.period.slotsPaid, "USD")} />
              </dl>
              <div className="mt-4 border-t border-hairline pt-4">
                <EmptyState
                  compact
                  icon={Store}
                  title="No store purchase records yet"
                  description="There are no store module purchase records in the data, so store revenue is not shown."
                />
              </div>
            </CardBody>
          </Card>
        </div>

        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Six-month revenue line"
              icon={<ChartColumn className="size-4" />}
              description="Paid orders in pesos by month, ending with the selected range. Dollar orders appear in the money section above."
            />
            <CardBody className="border-t border-hairline">
              <ReportsLineChart
                label="Revenue (PHP)"
                points={revenuePoints}
                totalLabel={`${formatCents(revenueTotal, "PHP")} total`}
                ariaLabel={`Revenue in pesos over six months ending ${range.selectedLabel}.`}
                format="currency"
                currency="PHP"
                emptyTitle="No paid orders in this period"
                emptyDescription="Revenue appears here once a PayMongo payment order is paid."
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Six-month churn line"
              icon={<ChartColumn className="size-4" />}
              description="Churn rate by month for the same six months."
            />
            <CardBody className="border-t border-hairline">
              <ReportsLineChart
                label="Churn rate (%)"
                points={churnPoints}
                totalLabel={
                  sixChurn.ratePercent === null
                    ? "No total"
                    : `${formatChurnRate(sixChurn.ratePercent)} over the last 6 months`
                }
                ariaLabel="Churn rate over the last six months."
                format="number"
                emptyTitle="No churn rate to show yet"
                emptyDescription="A month appears on the line only when it has started and a starting base was saved."
              />
              {churnMissingNote ? (
                <p className="mt-3 text-xs leading-5 text-muted">
                  Months with no saved starting base are left off the line.
                </p>
              ) : null}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
