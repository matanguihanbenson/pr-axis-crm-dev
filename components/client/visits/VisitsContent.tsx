import Link from "next/link";
import { ContactFilterChip } from "@/components/shared/ContactFilterChip";
import { DataTable, type Column } from "@/components/shared/DataTable";
import { Pagination } from "@/components/shared/Pagination";
import { RowActions } from "@/components/shared/RowActions";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { STATUS_TONE } from "@/features/appointment/schedule";
import { visitPriceWords, visitStatusWords } from "@/lib/db/contact-visits";
import type { VisitListRow, VisitsPageData } from "@/lib/db/visits";
import { visitMomentWords } from "@/lib/visit-repeat";
import { DEFAULT_WORK_WORD, workWords } from "@/lib/visit-words";
import {
  VISITS_PAGE_SIZE,
  cancelledVisitsWords,
  visitCalendarHref,
  visitsCopy,
  visitsSummaryWords,
  type VisitStatusFilter,
} from "@/lib/visits-words";
import { VisitsEmpty } from "./VisitsEmpty";
import { VisitsFilters } from "./VisitsFilters";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";

export function VisitsContent({
  data,
  people,
  services,
  initial,
  viewHref,
  pageHref,
  clearHref,
  contact,
  reportMode = false,
  workWord = DEFAULT_WORK_WORD,
  exportParams,
}: {
  data: VisitsPageData;
  people: { id: string; label: string }[];
  services: { id: string; name: string }[];
  initial: { staff: string; service: string; q: string; contact?: string; status?: string; range?: string };
  viewHref: (view: "upcoming" | "past") => string;
  pageHref: (page: number) => string;
  clearHref: string;
  contact?: { name: string | null; clearHref: string } | null;
  reportMode?: boolean;
  workWord?: unknown;
  exportParams?: Record<string, string | undefined>;
}) {
  const words = workWords(workWord);
  const copy = visitsCopy(workWord);
  const statusFilter = (initial.status || null) as VisitStatusFilter | null;
  const contactSelected = Boolean(initial.contact);
  const filtering = Boolean(
    initial.q ||
      initial.staff ||
      initial.service ||
      contactSelected ||
      initial.status ||
      initial.range ||
      reportMode,
  );
  const shownFrom = data.totalRows === 0 ? 0 : (data.page - 1) * VISITS_PAGE_SIZE + 1;
  const shownTo = Math.min(data.page * VISITS_PAGE_SIZE, data.totalRows);

  const columns: Column<VisitListRow>[] = [
    {
      key: "when",
      header: "Day and time",
      render: (row) => (
        <span className="tabular-nums">{visitMomentWords(row.startsAt, data.timeZone)}</span>
      ),
    },
    {
      key: "person",
      header: "Person",
      render: (row) => (
        <span className="flex min-w-0 flex-col items-start gap-0.5 max-xl:items-end">
          <Link
            href={`/contacts/${row.contactId}`}
            className="touch-target inline-flex items-center font-medium wrap-anywhere text-accent hover:underline"
          >
            {row.contactName}
          </Link>
          {row.companyId && row.companyName ? (
            <Link
              href={`/companies/${row.companyId}`}
              className="touch-target inline-flex items-center text-xs wrap-anywhere text-muted hover:text-accent hover:underline"
            >
              {row.companyName}
            </Link>
          ) : null}
        </span>
      ),
    },
    {
      key: "service",
      header: "Service",
      render: (row) => <span className="wrap-anywhere">{row.serviceName ?? row.title}</span>,
    },
    {
      key: "price",
      header: "Price",
      numeric: true,
      render: (row) => (
        <span className="tabular-nums">
          {visitPriceWords(row.priceCents, data.currency) ?? copy.noPrice}
        </span>
      ),
    },
    {
      key: "state",
      header: "State",
      render: (row) => (
        <Badge tone={STATUS_TONE[row.status]}>{visitStatusWords(row.status)}</Badge>
      ),
    },
    {
      key: "servedBy",
      header: "Handled by",
      render: (row) => <span>{row.staffName ?? copy.nobody}</span>,
    },
  ];

  const empty = (
    <VisitsEmpty
      filtering={filtering}
      hasAny={data.hasAny}
      view={data.view}
      clearHref={clearHref}
      statusFilter={statusFilter}
      serviceSelected={Boolean(initial.service)}
      contactSelected={contactSelected}
      rangeActive={Boolean(initial.range)}
      workWord={workWord}
    />
  );

  return (
    <Card className="@container">
      {!reportMode ? (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3 max-sm:[&>nav]:grid max-sm:[&>nav]:w-full max-sm:[&>nav]:grid-cols-2">
          <ViewSwitcher
            label={`${words.many} views`}
            items={[
              {
                value: "upcoming",
                label: "Upcoming",
                href: viewHref("upcoming"),
                isActive: data.view === "upcoming",
              },
              {
                value: "past",
                label: "Past",
                href: viewHref("past"),
                isActive: data.view === "past",
              },
            ]}
          />
          <DownloadCsvButton kind="visits" params={exportParams} />
        </header>
      ) : (
        <header className="flex justify-end border-b border-hairline px-4 py-3">
          <DownloadCsvButton kind="visits" params={exportParams} />
        </header>
      )}
      <CardBody flush className="divide-y divide-hairline">
        <header className="space-y-3 px-4 py-3">
          {contact ? (
            <ContactFilterChip name={contact.name} clearHref={contact.clearHref} />
          ) : null}
          <VisitsFilters people={people} services={services} initial={initial} workWord={workWord} />
        </header>

        {data.totalRows > 0 ? (
          <p className="px-4 py-3 text-sm tabular-nums text-ink">
            {visitsSummaryWords({
              view: data.view,
              count: data.count,
              totalCents: data.totalCents,
              currency: data.currency,
              marker: data.marker,
              timeZone: data.timeZone,
              workWord,
            })}
            {data.cancelled > 0 ? (
              <span className="text-muted"> {cancelledVisitsWords(data.cancelled)}</span>
            ) : null}
          </p>
        ) : null}

        <DataTable
          embedded
          rows={data.rows}
          columns={columns}
          getRowKey={(row) => row.id}
          rowHref={(row) => visitCalendarHref(row.startsAt, row.id, data.timeZone)}
          actions={(row) => (
            <RowActions
              name={`${row.contactName} on ${visitMomentWords(row.startsAt, data.timeZone)}`}
              items={[
                {
                  label: "Open on calendar",
                  icon: "calendar",
                  href: visitCalendarHref(row.startsAt, row.id, data.timeZone),
                },
              ]}
            />
          )}
          empty={empty}
        />

        {data.totalRows > 0 ? (
          <footer className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs tabular-nums text-muted">
            <p>
              Showing {shownFrom} to {shownTo} of {data.totalRows}
            </p>
            <Pagination
              page={data.page}
              pages={data.pageCount}
              href={pageHref}
              label={`${words.many} pages`}
            />
          </footer>
        ) : null}
      </CardBody>
    </Card>
  );
}
