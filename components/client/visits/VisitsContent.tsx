import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { ContactFilterChip } from "@/components/shared/ContactFilterChip";
import { DataTable, type Column } from "@/components/shared/DataTable";
import { Pagination } from "@/components/shared/Pagination";
import { RowActions } from "@/components/shared/RowActions";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { STATUS_TONE } from "@/features/appointment/schedule";
import { visitPriceWords, visitStatusWords } from "@/lib/db/contact-visits";
import type { VisitListRow, VisitsPageData } from "@/lib/db/visits";
import { visitMomentWords } from "@/lib/visit-repeat";
import { DEFAULT_WORK_WORD, workCountWords, workWords } from "@/lib/visit-words";
import {
  VISITS_PAGE_SIZE,
  cancelledVisitsWords,
  groupVisitsByDay,
  visitCalendarHref,
  visitDayHeading,
  visitDayKey,
  visitsCopy,
  visitsSummaryWords,
  type VisitStatusFilter,
} from "@/lib/visits-words";
import { VisitsEmpty } from "./VisitsEmpty";
import { VisitsFilters } from "./VisitsFilters";

export function VisitsContent({
  upcoming,
  earlier,
  people,
  services,
  initial,
  clearHref,
  contact,
  reportMode = false,
  workWord = DEFAULT_WORK_WORD,
  today,
  exportParams,
  upcomingPageHref,
  earlierPageHref,
}: {
  upcoming: VisitsPageData;
  earlier?: VisitsPageData | null;
  people: { id: string; label: string }[];
  services: { id: string; name: string }[];
  initial: { staff: string; service: string; q: string; contact?: string; status?: string; range?: string };
  clearHref: string;
  contact?: { name: string | null; clearHref: string } | null;
  reportMode?: boolean;
  workWord?: unknown;
  today: string;
  exportParams?: Record<string, string | undefined>;
  upcomingPageHref: (page: number) => string;
  earlierPageHref: (page: number) => string;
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

  const columns: Column<VisitListRow>[] = [
    {
      key: "when",
      header: "Day and time",
      render: (row) => (
        <span className="tabular-nums">{visitMomentWords(row.startsAt, upcoming.timeZone)}</span>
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
          {visitPriceWords(row.priceCents, upcoming.currency) ?? copy.noPrice}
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

  function renderTable(
    data: VisitsPageData,
    view: "upcoming" | "past",
    pageHref: (page: number) => string,
  ) {
    const groups = groupVisitsByDay(data.rows, today, data.timeZone);
    const shownFrom = data.totalRows === 0 ? 0 : (data.page - 1) * VISITS_PAGE_SIZE + 1;
    const shownTo = Math.min(data.page * VISITS_PAGE_SIZE, data.totalRows);
    return (
      <>
        <p className="px-4 py-3 text-sm tabular-nums text-ink">
          {visitsSummaryWords({
            view,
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
          group={{
            by: (row) => visitDayKey(row.startsAt, data.timeZone),
            order: groups.map((group) => group.day),
            render: (key, rows) => (
              <div className="flex min-h-9 items-baseline gap-2 bg-raised/40 px-4 py-2">
                <h3 className="text-xs font-semibold text-ink">
                  {visitDayHeading(key, today)}{" "}
                  <span className="font-normal tabular-nums text-muted">
                    {workCountWords(rows.length, workWord)}
                  </span>
                </h3>
              </div>
            ),
          }}
        />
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
      </>
    );
  }

  const emptyReport = (
    <VisitsEmpty
      filtering={filtering}
      hasAny={upcoming.hasAny}
      view="past"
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
      <header className="flex justify-end border-b border-hairline px-4 py-3">
        <DownloadCsvButton kind="visits" params={exportParams} />
      </header>
      <CardBody flush className="divide-y divide-hairline">
        <header className="space-y-3 px-4 py-3">
          {contact ? (
            <ContactFilterChip name={contact.name} clearHref={contact.clearHref} />
          ) : null}
          <VisitsFilters people={people} services={services} initial={initial} workWord={workWord} />
        </header>

        {reportMode ? (
          upcoming.rows.length > 0 ? (
            renderTable(upcoming, "past", upcomingPageHref)
          ) : (
            emptyReport
          )
        ) : (
          <>
            <section aria-labelledby="upcoming-heading">
              <h2
                id="upcoming-heading"
                className="px-4 py-2.5 text-sm font-semibold text-ink"
              >
                Upcoming
              </h2>
              {upcoming.rows.length > 0 ? (
                renderTable(upcoming, "upcoming", upcomingPageHref)
              ) : (
                <p className="px-4 pb-3 text-sm text-muted">{copy.emptyUpcoming}</p>
              )}
            </section>
            <section>
              <details className="group">
                <summary className="touch-target flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
                  <h2 className="text-sm font-semibold text-ink">
                    {copy.earlierHeading(earlier?.totalRows ?? 0)}
                  </h2>
                  <ChevronDown
                    aria-hidden
                    className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"
                  />
                </summary>
                {earlier && earlier.rows.length > 0 ? (
                  renderTable(earlier, "past", earlierPageHref)
                ) : (
                  <p className="px-4 pb-3 text-sm text-muted">{copy.emptyEarlier}</p>
                )}
              </details>
            </section>
          </>
        )}
      </CardBody>
    </Card>
  );
}
