import Link from "next/link";
import { Clock } from "lucide-react";
import { ComparisonBars } from "@/components/shared/ComparisonBars";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import {
  DASHBOARD_WEEK_COPY,
  weekComparisonWords,
  type DashboardWeekData,
  type DashboardWeekProject,
} from "@/lib/dashboard-time";
import { formatHours } from "@/lib/time-entries";

function projectRows(projects: DashboardWeekProject[]) {
  return projects.map((project) => ({
    key: project.id,
    label: project.name,
    count: project.minutes,
    href: `/projects/${project.id}`,
  }));
}

export function YourWeekCard({ data }: { data: DashboardWeekData }) {
  const hasTime = data.ownMinutes > 0 || (data.teamMinutes ?? 0) > 0;
  const comparison = weekComparisonWords(data.ownMinutes, data.previousOwnMinutes);
  const firstProjects = data.projects.slice(0, 5);
  const restProjects = data.projects.slice(5);

  return (
    <Card>
      <CardHeader
        title={DASHBOARD_WEEK_COPY.title}
        icon={<Clock className="size-4" aria-hidden />}
        description="Hours logged this week, Monday to today."
        info={
          <InfoPopover
            title={DASHBOARD_WEEK_COPY.infoTitle}
            label={DASHBOARD_WEEK_COPY.title}
            body={DASHBOARD_WEEK_COPY.infoBody}
            align="end"
          />
        }
        action={
          <Button
            size="sm"
            variant="secondary"
            href="/tasks"
            className="touch-target min-h-11"
          >
            {DASHBOARD_WEEK_COPY.startTimer}
          </Button>
        }
      />
      <CardBody className="border-t border-hairline">
        {!hasTime ? (
          <p className="text-sm text-muted">{DASHBOARD_WEEK_COPY.noTime}</p>
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Stat
                label={DASHBOARD_WEEK_COPY.ownHours}
                value={
                  <>
                    {formatHours(data.ownMinutes)}
                    {comparison ? (
                      <span className="mt-0.5 block text-xs font-normal tabular-nums text-muted">
                        {comparison}
                      </span>
                    ) : null}
                  </>
                }
              />
              {data.teamMinutes !== null ? (
                <Stat
                  label={DASHBOARD_WEEK_COPY.teamHours}
                  value={formatHours(data.teamMinutes)}
                />
              ) : null}
            </dl>
            {firstProjects.length > 0 ? (
              <section
                aria-label={DASHBOARD_WEEK_COPY.projects}
                className="mt-4 border-t border-hairline pt-4"
              >
                <h3 className="mb-3 text-xs font-semibold text-ink">
                  {DASHBOARD_WEEK_COPY.projects}
                </h3>
                <ComparisonBars
                  label={DASHBOARD_WEEK_COPY.projects}
                  rows={projectRows(firstProjects)}
                  formatValue={formatHours}
                />
                {restProjects.length > 0 ? (
                  <details className="group mt-3 border-t border-hairline pt-2">
                    <summary className="touch-target flex min-h-11 cursor-pointer list-none items-center text-xs font-medium text-accent hover:underline focus-visible:underline [&::-webkit-details-marker]:hidden">
                      {DASHBOARD_WEEK_COPY.showRest}
                    </summary>
                    <div className="mt-2">
                      <ComparisonBars
                        label={DASHBOARD_WEEK_COPY.projects}
                        rows={projectRows(restProjects)}
                        formatValue={formatHours}
                      />
                    </div>
                  </details>
                ) : null}
              </section>
            ) : null}
          </>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
          <Link
            href="/projects"
            className="touch-target inline-flex min-h-11 items-center rounded-sm px-2 text-xs text-accent hover:underline"
          >
            {DASHBOARD_WEEK_COPY.seeTime}
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}
