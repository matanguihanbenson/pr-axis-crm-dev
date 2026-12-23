import Link from "next/link";
import { Card, CardBody } from "@/components/ui/Card";
import {
  PROJECT_STRIP,
  projectCountWords,
  projectPeopleWords,
  projectStripHref,
  type ProjectStripFilter,
  type ProjectStripSummary,
} from "@/lib/project-list";
import { formatHours } from "@/lib/time-entries";
import { formatMoney } from "@/lib/utils/money";

export function ProjectListSummary({
  summary,
  currency = null,
  activeFilter = null,
}: {
  summary: ProjectStripSummary;
  currency?: string | null;
  activeFilter?: ProjectStripFilter | null;
}) {
  const tiles: Record<ProjectStripFilter, { value: string; detail: string | null }> = {
    active: {
      value: summary.activeCount.toLocaleString("en-US"),
      detail: projectCountWords(summary.activeCount),
    },
    "hours-week": {
      value: formatHours(summary.weekMinutes),
      detail: projectPeopleWords(summary.weekPeopleCount),
    },
    "profit-month": {
      value: formatMoney(summary.monthProfitCents / 100, currency),
      detail: null,
    },
    "over-estimate": {
      value: summary.overEstimateCount.toLocaleString("en-US"),
      detail: projectCountWords(summary.overEstimateCount),
    },
  };
  return (
    <Card>
      <CardBody>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {PROJECT_STRIP.map((item) => {
            const active = activeFilter === item.key;
            const tile = tiles[item.key];
            return (
              <Link
                key={item.key}
                href={projectStripHref({ filter: item.key, active })}
                scroll={false}
                aria-current={active ? "true" : undefined}
                className={`flex min-h-11 min-w-0 flex-col justify-center gap-1 rounded-control border px-3 py-2 text-left no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active
                    ? "border-accent bg-accent/10 text-ink"
                    : "border-hairline bg-raised text-ink hover:bg-surface"
                }`}
              >
                <span className="text-xs font-medium wrap-anywhere text-muted">{item.label}</span>
                <span className="text-lg font-semibold tabular-nums wrap-anywhere text-ink">
                  {tile.value}
                </span>
                {tile.detail ? (
                  <span className="text-xs tabular-nums wrap-anywhere text-muted">{tile.detail}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </CardBody>
    </Card>
  );
}
