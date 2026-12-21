import Link from "next/link";
import { Clock, FolderKanban, Users } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import {
  REPORT_TIME_COPY,
  REPORT_TIME_MAX_ROWS,
  REPORT_TIME_PAGE_SIZE,
  REPORT_TIME_RANGES,
  formatReportTimeDates,
  reportTimeCountWords,
  reportTimeHref,
  type ReportTimeData,
} from "@/lib/report-time";
import { TIME_COPY, formatHours } from "@/lib/time-entries";

export function ReportTimeTab({
  data,
  rangeSlug,
  projectLimit,
  personLimit,
}: {
  data: ReportTimeData;
  rangeSlug: string;
  projectLimit: number;
  personLimit: number;
}) {
  const rangeItems = REPORT_TIME_RANGES.map((range) => ({
    value: range.key,
    label: range.label,
    href: reportTimeHref({
      rangeSlug,
      range: range.key,
      from: data.range.from,
      to: data.range.to,
    }),
    isActive: data.range.key === range.key,
  }));
  const projectMoreHref = reportTimeHref({
    rangeSlug,
    range: data.range.key,
    from: data.range.from,
    to: data.range.to,
    projectLimit: Math.min(REPORT_TIME_MAX_ROWS, projectLimit + REPORT_TIME_PAGE_SIZE),
    personLimit,
  });
  const personMoreHref = reportTimeHref({
    rangeSlug,
    range: data.range.key,
    from: data.range.from,
    to: data.range.to,
    projectLimit,
    personLimit: Math.min(REPORT_TIME_MAX_ROWS, personLimit + REPORT_TIME_PAGE_SIZE),
  });
  const isEmpty = data.totalMinutes === 0;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <header className="grid min-w-0 grid-cols-1 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ViewSwitcher label={REPORT_TIME_COPY.rangeLabel} items={rangeItems} />
          <p className="text-xs tabular-nums text-muted">{formatReportTimeDates(data.range)}</p>
        </div>
        {data.range.key === "custom" ? (
          <form
            action="/reports"
            method="get"
            className="grid max-w-xl min-w-0 grid-cols-1 gap-2 rounded-control border border-hairline bg-surface p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          >
            <input type="hidden" name="range" value={rangeSlug} />
            <input type="hidden" name="view" value="time" />
            <input type="hidden" name="time" value="custom" />
            <label className="min-w-0 space-y-1">
              <span className="block text-xs text-muted">{REPORT_TIME_COPY.customFrom}</span>
              <input
                type="date"
                name="from"
                required
                defaultValue={data.range.from}
                className="block min-h-11 w-full rounded-control border border-hairline bg-surface px-2 text-sm text-ink"
              />
            </label>
            <label className="min-w-0 space-y-1">
              <span className="block text-xs text-muted">{REPORT_TIME_COPY.customTo}</span>
              <input
                type="date"
                name="to"
                required
                defaultValue={data.range.to}
                className="block min-h-11 w-full rounded-control border border-hairline bg-surface px-2 text-sm text-ink"
              />
            </label>
            <Button type="submit" variant="secondary" className="touch-target min-h-11">
              {REPORT_TIME_COPY.apply}
            </Button>
          </form>
        ) : null}
      </header>

      <Card>
        <CardHeader
          title={REPORT_TIME_COPY.title}
          icon={<Clock className="size-4" aria-hidden />}
          description={REPORT_TIME_COPY.description}
        />
        <CardBody className="border-t border-hairline">
          {isEmpty ? (
            <EmptyState
              compact
              icon={Clock}
              title={REPORT_TIME_COPY.empty}
              description={REPORT_TIME_COPY.emptyHint}
            />
          ) : (
            <>
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Stat
                  label={REPORT_TIME_COPY.totalHours}
                  value={formatHours(data.totalMinutes)}
                />
                <Stat
                  label={REPORT_TIME_COPY.peopleWithHours}
                  value={data.peopleCount.toLocaleString("en-US")}
                />
                <Stat
                  label={REPORT_TIME_COPY.projectsWithHours}
                  value={data.projectsCount.toLocaleString("en-US")}
                />
              </dl>

              <section
                aria-labelledby="report-time-by-project"
                className="mt-4 border-t border-hairline pt-4"
              >
                <h3
                  id="report-time-by-project"
                  className="flex items-center gap-2 text-sm font-semibold text-ink"
                >
                  <FolderKanban className="size-4 text-muted" aria-hidden />
                  {REPORT_TIME_COPY.byProject}
                </h3>
                <ul className="mt-2 divide-y divide-hairline">
                  {data.projects.map((project) => (
                    <li
                      key={project.id}
                      className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm"
                    >
                      <Link
                        href={project.href}
                        className="touch-target inline-flex min-w-0 items-center font-medium wrap-anywhere text-ink underline-offset-2 hover:text-accent hover:underline"
                      >
                        {project.name}
                      </Link>
                      <span className="shrink-0 text-right tabular-nums text-muted">
                        <span className="block font-medium text-ink">
                          {formatHours(project.totalMinutes)}
                        </span>
                        <span className="block text-xs">
                          {reportTimeCountWords(project.peopleCount, "person", "people")}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                {data.projectsHasMore && projectLimit < REPORT_TIME_MAX_ROWS ? (
                  <div className="mt-3">
                    <Button
                      href={projectMoreHref}
                      variant="secondary"
                      className="touch-target min-h-11"
                    >
                      {TIME_COPY.showMore}
                    </Button>
                  </div>
                ) : null}
              </section>

              <section
                aria-labelledby="report-time-by-person"
                className="mt-4 border-t border-hairline pt-4"
              >
                <h3
                  id="report-time-by-person"
                  className="flex items-center gap-2 text-sm font-semibold text-ink"
                >
                  <Users className="size-4 text-muted" aria-hidden />
                  {REPORT_TIME_COPY.byPerson}
                </h3>
                <ul className="mt-2 divide-y divide-hairline">
                  {data.people.map((person) => (
                    <li
                      key={person.key}
                      className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm"
                    >
                      <span className="min-w-0 font-medium wrap-anywhere text-ink">
                        {person.name}
                      </span>
                      <span className="shrink-0 text-right tabular-nums text-muted">
                        <span className="block font-medium text-ink">
                          {formatHours(person.totalMinutes)}
                        </span>
                        <span className="block text-xs">
                          {reportTimeCountWords(person.projectCount, "project", "projects")}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                {data.peopleHasMore && personLimit < REPORT_TIME_MAX_ROWS ? (
                  <div className="mt-3">
                    <Button
                      href={personMoreHref}
                      variant="secondary"
                      className="touch-target min-h-11"
                    >
                      {TIME_COPY.showMore}
                    </Button>
                  </div>
                ) : null}
              </section>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
