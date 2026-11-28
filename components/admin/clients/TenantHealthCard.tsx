import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ResolveErrorButton } from "@/components/admin/clients/ResolveErrorButton";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { StatusDot } from "@/components/shared/StatusDot";
import type { HealthDay } from "@/lib/db/clients";
import type { HealthEvent } from "@/lib/db/types";
import type { TenantHealthState } from "@/lib/health/status";
import { formatDate, formatDateTime, formatRelative } from "@/lib/utils/format";

const STATE_LABEL: Record<TenantHealthState, string> = {
  healthy: "Healthy",
  degraded: "Degraded",
  down: "Down",
};
const STATE_DOT: Record<TenantHealthState, string> = {
  healthy: "bg-ok",
  degraded: "bg-warn",
  down: "bg-danger",
};
const SEVERITY_TONE = {
  info: "neutral",
  warning: "warn",
  error: "danger",
  critical: "danger",
} as const;

function weekday(date: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(
    new Date(`${date}T12:00:00`),
  );
}

export function TenantHealthCard({
  health,
  history,
  errors,
}: {
  health: {
    state: TenantHealthState;
    lastHeartbeat: string | null;
    sent24h: number;
    failed24h: number;
  };
  history: HealthDay[];
  errors: HealthEvent[];
}) {
  return (
    <Card>
      <CardHeader
        title="Health"
        description="Heartbeat, message delivery, and open errors."
        info={
          <InfoPopover
            title="Client health"
            label="client health"
            body="This client's health, from the heartbeat and the error log. Green means the heartbeat is current and there are no errors in the last 24 hours. Red means the heartbeat stopped or a critical error is open."
          />
        }
      />
      <CardBody flush>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-b border-hairline px-5 py-4 sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted">Health</dt>
            <dd className="mt-1">
              <StatusDot state={health.state} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Last heartbeat</dt>
            <dd
              className="mt-1 text-lg font-semibold text-ink"
              title={health.lastHeartbeat ? formatDateTime(health.lastHeartbeat) : undefined}
            >
              {health.lastHeartbeat ? formatRelative(health.lastHeartbeat) : "Never"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Sent, 24 hours</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{health.sent24h}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Failed, 24 hours</dt>
            <dd
              className={`mt-1 text-lg font-semibold tabular-nums ${
                health.failed24h > 0 ? "text-danger" : "text-ink"
              }`}
            >
              {health.failed24h}
            </dd>
          </div>
        </dl>

        <div className="border-b border-hairline px-5 py-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted">7 day history</p>
            <ul className="flex flex-wrap items-center gap-3">
              {(Object.keys(STATE_LABEL) as TenantHealthState[]).map((state) => (
                <li key={state} className="flex items-center gap-1.5 text-[11px] text-muted">
                  <span aria-hidden="true" className={`h-1.5 w-3 rounded-full ${STATE_DOT[state]}`} />
                  {STATE_LABEL[state]}
                </li>
              ))}
            </ul>
          </div>
          <ul className="flex items-end gap-1.5">
            {history.map((day) => (
              <li
                key={day.date}
                className="min-w-0 flex-1"
                title={`${formatDate(day.date)}: ${STATE_LABEL[day.state]}`}
              >
                <span aria-hidden="true" className={`block h-1.5 rounded-full ${STATE_DOT[day.state]}`} />
                <span className="mt-1.5 block text-center text-[10px] text-muted">
                  {weekday(day.date)}
                </span>
                <span className="sr-only">
                  {formatDate(day.date)}: {STATE_LABEL[day.state]}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="px-5 py-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-muted">Open errors</h3>
            <span className="text-[11px] tabular-nums text-muted">
              {errors.length} {errors.length === 1 ? "error" : "errors"}
            </span>
          </div>
          {errors.length === 0 ? (
            <p className="text-sm text-muted">No open errors.</p>
          ) : (
            <ul className="divide-y divide-hairline rounded-control border border-hairline">
              {errors.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-start justify-between gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono text-[11px] text-danger">{event.code}</code>
                      <Badge tone={SEVERITY_TONE[event.severity]}>{event.severity}</Badge>
                      {event.module ? (
                        <span className="text-xs text-muted">{event.module}</span>
                      ) : null}
                      {event.workflow ? (
                        <span className="text-xs text-muted">{event.workflow}</span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-ink">{event.message}</p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      First seen {formatRelative(event.first_seen_at)}, last seen{" "}
                      {formatRelative(event.last_seen_at)}, {event.occurrences}{" "}
                      {event.occurrences === 1 ? "time" : "times"}
                    </p>
                  </div>
                  <ResolveErrorButton eventId={event.id} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
