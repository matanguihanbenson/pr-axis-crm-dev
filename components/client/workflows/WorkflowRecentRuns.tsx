import { History } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { WORKFLOW_COPY, type RecentWorkflowRun } from "@/lib/workflows";
import { formatDateTime } from "@/lib/utils/format";

const OUTCOME_TONE = {
  neutral: "text-muted",
  ok: "text-ink",
  warn: "text-warn",
  danger: "text-danger",
} as const;

export function WorkflowRecentRuns({
  runs,
  timeZone,
}: {
  runs: RecentWorkflowRun[];
  timeZone: string;
}) {
  return (
    <section
      id="recent-runs"
      className="min-w-0 scroll-mt-4 space-y-3"
      aria-labelledby="workflow-recent-runs-heading"
    >
      <div>
        <h2 id="workflow-recent-runs-heading" className="text-base font-semibold text-ink">
          {WORKFLOW_COPY.recentHeading}
        </h2>
        <p className="text-sm text-muted">{WORKFLOW_COPY.recentDescription}</p>
      </div>

      <Card>
        <CardBody flush>
          {runs.length === 0 ? (
            <div className="p-4">
              <EmptyState
                compact
                icon={History}
                title={WORKFLOW_COPY.recentEmptyTitle}
                description={WORKFLOW_COPY.recentEmptyBody}
                headingLevel={3}
              />
            </div>
          ) : (
            <>
              <ol className="divide-y divide-hairline">
                {runs.map((run) => (
                  <li key={run.id} className="min-w-0 px-4 py-3">
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold wrap-anywhere text-ink">
                          {run.workflowName}
                        </h3>
                        <p className="mt-0.5 text-xs wrap-anywhere text-muted">
                          {run.workflowId}
                        </p>
                      </div>
                      <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2">
                        <Badge tone={run.outcome.tone === "danger" ? "danger" : run.outcome.tone === "warn" ? "warn" : run.outcome.tone === "ok" ? "ok" : "neutral"}>
                          <span className={OUTCOME_TONE[run.outcome.tone]}>{run.outcome.label}</span>
                        </Badge>
                        {run.at ? (
                          <time
                            dateTime={run.at}
                            className="text-xs tabular-nums text-muted"
                          >
                            {formatDateTime(run.at, timeZone)}
                          </time>
                        ) : null}
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs tabular-nums text-muted">
                      {WORKFLOW_COPY.itemsLabel}
                      {run.outcome.count}
                    </p>
                  </li>
                ))}
              </ol>
              <p className="border-t border-hairline px-4 py-3 text-xs wrap-anywhere text-muted">
                {WORKFLOW_COPY.recentCountNote}
              </p>
            </>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
