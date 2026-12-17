import { BriefcaseBusiness } from "lucide-react";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { DataTable, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { PageHeader } from "@/components/shared/PageHeader";
import { ReportRangeLine } from "@/components/shared/ReportRangeLine";
import { archiveReasonLine, type ArchivedDeal } from "@/lib/db/opportunity-archive";
import type { ReportRangeSlug } from "@/lib/report-links";
import { formatDate } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

export function PipelineClosedDeals({
  rows,
  total,
  page,
  pageCount,
  outcome,
  rangeSlug,
  rangeTitle,
  timeZone,
  currency,
}: {
  rows: ArchivedDeal[];
  total: number;
  page: number;
  pageCount: number;
  outcome: "won" | "lost";
  rangeSlug: ReportRangeSlug;
  rangeTitle: string;
  timeZone: string;
  currency: string | null;
}) {
  const pageHref = (target: number) => {
    const query = new URLSearchParams({ range: rangeSlug, outcome });
    if (target > 1) query.set("page", String(target));
    return `/pipeline?${query.toString()}`;
  };

  const columns: Column<ArchivedDeal>[] = [
    {
      key: "title",
      header: "Deal",
      render: (row) => <span className="font-medium text-ink">{row.title}</span>,
    },
    {
      key: "person",
      header: "Person",
      render: (row) => <span className="text-muted">{row.contact_name ?? "Not recorded"}</span>,
    },
    {
      key: "stage",
      header: "Stage",
      render: (row) => <span className="text-muted">{row.stage_name ?? "Not recorded"}</span>,
    },
    {
      key: "outcome",
      header: "Outcome",
      render: (row) => <span className="text-muted">{archiveReasonLine(row.contact_lifecycle)}</span>,
    },
    {
      key: "value",
      header: "Value",
      numeric: true,
      render: (row) => (
        <span className="tabular-nums text-muted">
          {row.value_amount == null
            ? "No value"
            : formatMoney(row.value_amount, row.value_currency_code ?? currency)}
        </span>
      ),
    },
    {
      key: "archived",
      header: "Closed",
      render: (row) => (
        <span className="tabular-nums text-muted">
          {formatDate(row.archived_at, timeZone)}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Pipeline"
        description="Closed deals in the report range."
        backHref="/pipeline"
        actions={<DownloadCsvButton kind="deals" params={{ range: rangeSlug, outcome }} />}
      />
      <div className="mb-4">
        <ReportRangeLine
          title={rangeTitle}
          clearHref="/pipeline"
          filter={{
            label: outcome === "won" ? "Won deals" : "Lost deals",
            href: "/pipeline",
          }}
        />
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        empty={
          <EmptyState
            headingLevel={2}
            icon={BriefcaseBusiness}
            title={
              outcome === "won"
                ? "No won deals in this range."
                : "No lost deals in this range."
            }
          />
        }
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
        <p>
          {total === 0
            ? "No matching deals"
            : `Showing ${(page - 1) * 50 + 1} to ${Math.min(page * 50, total)} of ${total}`}
        </p>
        <Pagination page={page} pages={pageCount} href={pageHref} label="Closed deal pages" />
      </div>
    </>
  );
}
