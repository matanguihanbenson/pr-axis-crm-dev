import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import {
  WEEK_AHEAD,
  weekAheadModel,
  type WeekAheadTask,
} from "@/lib/dashboard-week-ahead";
import { cn } from "@/lib/utils/cn";

export function DashboardWeekAheadCard({
  tasks,
  today,
  className,
}: {
  tasks: ReadonlyArray<WeekAheadTask>;
  today: string;
  className?: string;
}) {
  const model = weekAheadModel(tasks, today);

  return (
    <Card className={cn("rounded-control", className)}>
      <CardHeader
        title={WEEK_AHEAD.title}
        icon={<CalendarDays className="size-4" aria-hidden />}
        description={WEEK_AHEAD.description}
        info={
          <InfoPopover
            title={WEEK_AHEAD.infoTitle}
            label={WEEK_AHEAD.title}
            body={WEEK_AHEAD.infoBody}
            align="end"
          />
        }
      />
      <CardBody flush className="border-t border-hairline">
        {model.rows.length === 0 ? (
          <div className="px-4 py-3">
            <p className="text-sm text-muted">{WEEK_AHEAD.empty}</p>
            <p className="mt-1 text-sm text-muted">{WEEK_AHEAD.emptyLine}</p>
          </div>
        ) : (
          <>
            <ul aria-label={WEEK_AHEAD.title} className="divide-y divide-hairline">
              {model.rows.map((row) => (
                <li key={row.id}>
                  <Link
                    href={row.href}
                    className="group flex min-h-11 flex-col justify-center gap-0.5 px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="text-sm font-medium wrap-anywhere text-ink group-hover:underline">
                      {row.title}
                    </span>
                    <span className="text-xs wrap-anywhere text-muted">{row.dueWords}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {model.moreLine ? (
              <p className="border-t border-hairline px-4 py-3 text-sm text-muted">
                {model.moreLine}
              </p>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
