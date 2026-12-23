import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { WORKFLOW_COPY, type WorkflowCardModel } from "@/lib/workflows";
import { formatDateTime } from "@/lib/utils/format";
import { WorkflowSwitch } from "./WorkflowSwitch";

const OUTCOME_TONE = {
  neutral: "text-muted",
  ok: "text-ink",
  warn: "text-warn",
  danger: "text-danger",
} as const;

export function WorkflowCard({
  card,
  timeZone,
}: {
  card: WorkflowCardModel;
  timeZone: string;
}) {
  const lastRun = card.lastRun;
  const items = lastRun?.outcome.count ?? 0;

  return (
    <Card className="h-full">
      <CardBody className="flex h-full flex-col gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h3 className="min-w-0 text-base font-semibold wrap-anywhere text-ink">
                {card.name}
              </h3>
              <Badge tone={card.on ? "ok" : "neutral"}>{card.on ? "On" : "Off"}</Badge>
            </div>
            <div className="flex min-h-11 min-w-11 shrink-0 items-start justify-end">
              <WorkflowSwitch
                workflowId={card.workflow}
                name={card.name}
                on={card.ownOn}
                disabled={card.masterOff}
                disabledReason={card.masterOff ? WORKFLOW_COPY.masterOffLine : undefined}
                scheduledInN8n={card.scheduledInN8n}
              />
            </div>
          </div>
          {!card.masterOff && !card.ownOn && !card.scheduledInN8n ? (
            <p className="text-xs wrap-anywhere text-muted">{WORKFLOW_COPY.workflowOffLine}</p>
          ) : null}
          {card.scheduledInN8n ? (
            <p className="text-xs wrap-anywhere text-muted">{WORKFLOW_COPY.n8nScheduleLine}</p>
          ) : null}
          {card.featureName !== card.name ? (
            <p className="text-xs wrap-anywhere text-muted">{card.featureName}</p>
          ) : null}
          <p className="text-sm wrap-anywhere text-ink">{card.does}</p>
        </div>

        <dl className="mt-auto space-y-1.5 text-sm">
          <div className="flex min-w-0 flex-wrap gap-x-1.5">
            <dt className="shrink-0 text-muted">Trigger:</dt>
            <dd className="min-w-0 wrap-anywhere text-ink">{card.trigger}</dd>
          </div>
          <div className="flex min-w-0 flex-wrap gap-x-1.5">
            <dt className="shrink-0 text-muted">Last run:</dt>
            <dd className="min-w-0 wrap-anywhere">
              {lastRun?.at ? (
                <>
                  <time dateTime={lastRun.at} className="tabular-nums text-muted">
                    {formatDateTime(lastRun.at, timeZone)}
                  </time>{" "}
                  <span className={OUTCOME_TONE[lastRun.outcome.tone]}>
                    {lastRun.outcome.label}
                  </span>
                </>
              ) : (
                <span className="text-muted">{WORKFLOW_COPY.neverRun}</span>
              )}
            </dd>
          </div>
          <div className="flex min-w-0 flex-wrap gap-x-1.5">
            <dt className="shrink-0 text-muted">Items handled:</dt>
            <dd className="min-w-0 tabular-nums text-ink">{items}</dd>
          </div>
          <div className="flex min-w-0 flex-wrap gap-x-1.5">
            <dt className="shrink-0 text-muted">Workflow:</dt>
            <dd className="min-w-0 wrap-anywhere text-xs text-muted">{card.workflow}</dd>
          </div>
        </dl>
      </CardBody>
    </Card>
  );
}
