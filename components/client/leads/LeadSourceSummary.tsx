import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { invoiceTotalWords } from "@/lib/invoice-words";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import {
  LEAD_SOURCE_COPY,
  LEAD_SOURCE_EMPTY,
  LEAD_SOURCE_MAX_ROWS,
  LEAD_SOURCE_PAGE_SIZE,
  LEAD_SOURCE_PERIODS,
  LEAD_SOURCE_STRIP_TITLE,
  leadSourceHref,
  type LeadSourcePeriod,
  type LeadSourceSummary as LeadSourceSummaryModel,
} from "@/lib/lead-source-summary";

export function LeadSourceSummary({
  summary,
  period,
  showLimit,
  tab,
  page,
  search,
  source,
  currency,
}: {
  summary: LeadSourceSummaryModel;
  currency: string | null;
  period: LeadSourcePeriod;
  showLimit: number;
  tab?: string | null;
  page?: number;
  search?: string;
  source?: string;
}) {
  const periodItems = LEAD_SOURCE_PERIODS.map((item) => ({
    value: item.key,
    label: item.label,
    href: leadSourceHref({ period: item.key, tab, page, search, source }),
    isActive: item.key === period,
  }));
  const visibleRows = summary.rows.slice(0, showLimit);
  const hasMore = summary.rows.length > visibleRows.length && showLimit < LEAD_SOURCE_MAX_ROWS;
  const showTable = summary.rows.some((row) => row.leads > 0 || row.wonCents > 0);
  const topEarner = [...summary.rows].sort((left, right) => right.wonCents - left.wonCents)[0];
  const bestEarner =
    topEarner && topEarner.wonCents > 0
      ? `Best earner: ${topEarner.label}, ${invoiceTotalWords(topEarner.wonCents, currency)}.`
      : null;
  const tiles = [
    {
      key: "leads",
      label: LEAD_SOURCE_COPY.leadsIn,
      value: summary.leads.toLocaleString("en-US"),
      detail: summary.changeLine,
    },
    {
      key: "won",
      label: LEAD_SOURCE_COPY.won,
      value: summary.won.toLocaleString("en-US"),
      detail: summary.winRateLine,
    },
    {
      key: "best",
      label: LEAD_SOURCE_COPY.bestSource,
      value: summary.bestSourceValue,
      detail: summary.bestSourceDetail,
    },
    {
      key: "average",
      label: LEAD_SOURCE_COPY.averageDays,
      value: summary.averageDaysValue,
      detail: null,
    },
  ];

  return (
    <section aria-label={LEAD_SOURCE_STRIP_TITLE} className="mb-4">
      <Card>
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">{LEAD_SOURCE_STRIP_TITLE}</h2>
            <ViewSwitcher label={LEAD_SOURCE_COPY.periodLabel} items={periodItems} />
          </div>
          {summary.isEmpty ? (
            <p className="text-sm text-muted">{LEAD_SOURCE_EMPTY}</p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {tiles.map((tile) => (
                  <div
                    key={tile.key}
                    className="flex min-h-11 min-w-0 flex-col justify-center gap-1 rounded-control border border-hairline bg-raised px-3 py-2 text-left text-ink"
                  >
                    <span className="text-xs font-medium wrap-anywhere text-muted">
                      {tile.label}
                    </span>
                    <span className="text-lg font-semibold tabular-nums wrap-anywhere text-ink">
                      {tile.value}
                    </span>
                    {tile.detail ? (
                      <span className="text-xs tabular-nums wrap-anywhere text-muted">
                        {tile.detail}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
              {showTable ? (
                <div className="border-t border-hairline pt-3">
                  <table className="w-full table-fixed border-collapse text-xs sm:text-sm">
                    <caption className="sr-only">{LEAD_SOURCE_COPY.tableCaption}</caption>
                    <thead>
                      <tr className="text-xs text-muted">
                        <th scope="col" className="w-[28%] px-1 py-2 text-left font-medium">
                          {LEAD_SOURCE_COPY.source}
                        </th>
                        <th scope="col" className="w-[16%] px-1 py-2 text-right font-medium">
                          {LEAD_SOURCE_COPY.leads}
                        </th>
                        <th scope="col" className="w-[16%] px-1 py-2 text-right font-medium">
                          {LEAD_SOURCE_COPY.wonColumn}
                        </th>
                        <th scope="col" className="w-[20%] px-1 py-2 text-right font-medium">
                          {LEAD_SOURCE_COPY.wonMoney}
                        </th>
                        <th scope="col" className="w-[16%] px-1 py-2 text-right font-medium">
                          {LEAD_SOURCE_COPY.winRate}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {visibleRows.map((row) => (
                        <tr key={row.key}>
                          <th
                            scope="row"
                            className="px-1 py-2 text-left font-medium wrap-anywhere text-ink"
                          >
                            {row.label}
                          </th>
                          <td className="px-1 py-2 text-right tabular-nums text-muted">
                            {row.leads.toLocaleString("en-US")}
                          </td>
                          <td className="px-1 py-2 text-right tabular-nums text-muted">
                            {row.won.toLocaleString("en-US")}
                          </td>
                          <td className="px-1 py-2 text-right tabular-nums text-muted">
                            {invoiceTotalWords(row.wonCents, currency)}
                          </td>
                          <td className="px-1 py-2 text-right tabular-nums text-muted">
                            {row.winRatePercent === null
                              ? LEAD_SOURCE_COPY.noLeads
                              : `${row.winRatePercent}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {bestEarner ? (
                    <p className="mt-3 text-sm text-ink wrap-anywhere">{bestEarner}</p>
                  ) : null}
                  <p className="mt-3 text-xs tabular-nums text-muted">{summary.totalsLine}</p>
                  {hasMore ? (
                    <div className="mt-2">
                      <Button
                        href={leadSourceHref({
                          period,
                          tab,
                          page,
                          search,
                          source,
                          show: showLimit + LEAD_SOURCE_PAGE_SIZE,
                        })}
                        variant="secondary"
                        size="sm"
                        className="min-h-11"
                      >
                        {LEAD_SOURCE_COPY.showMore}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
