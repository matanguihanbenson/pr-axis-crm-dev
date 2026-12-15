"use client";

import { Activity, CircleCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ResolveErrorButton } from "@/components/admin/clients/ResolveErrorButton";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { RunChartLegend, RunLineChart } from "@/components/shared/RunLineChart";
import { StatusDot } from "@/components/shared/StatusDot";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import type { HealthEvent } from "@/lib/db/types";
import type { TenantHealthState } from "@/lib/health/status";
import {
  HEALTH_WINDOWS,
  HEALTH_WINDOW_LABEL,
  type HealthWindow,
  type RunSeries,
  type TenantRunHealth,
} from "@/lib/modules/health";
import { formatDateTime, formatRelative } from "@/lib/utils/format";

const SEVERITY_TONE = {
  info: "neutral",
  warning: "warn",
  error: "danger",
  critical: "danger",
} as const;

export function TenantHealthCard({
  tenantId,
  health,
  errors,
  initialSeries,
  initialWindow,
}: {
  tenantId: string;
  health: {
    state: TenantHealthState;
    lastHeartbeat: string | null;
    sent24h: number;
    failed24h: number;
  };
  errors: HealthEvent[];
  initialSeries: RunSeries;
  initialWindow: HealthWindow;
}) {
  const [window, setWindow] = useState<HealthWindow>(initialWindow);
  const [series, setSeries] = useState<RunSeries>(initialSeries);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(
      `/api/admin/tenant-health?tenantId=${encodeURIComponent(tenantId)}&window=${window}`,
      { cache: "no-store" },
    )
      .then(async (response) => {
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const message =
            payload &&
            typeof payload === "object" &&
            "message" in payload &&
            typeof payload.message === "string"
              ? payload.message
              : "Client run health could not be refreshed.";
          throw new Error(message);
        }
        return payload as TenantRunHealth;
      })
      .then((data) => {
        if (!cancelled) setSeries(data.series);
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Client run health could not be refreshed.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tenantId, window]);

  return (
    <Card>
      <CardHeader
        title="Health"
        icon={<Activity aria-hidden className="size-4" />}
        action={<StatusDot state={health.state} />}
        description="Heartbeat, message delivery, run health, and open errors."
        info={
          <InfoPopover
            title="Client health"
            label="client health"
            body="This client's health, from the heartbeat and the error log. The chart shows the client's successful, failed and slow workflow runs in the selected time window. Green means the heartbeat is current and there are no errors in the last 24 hours. Red means the heartbeat stopped or a critical error is open."
          />
        }
      />
      <CardBody flush>
        <dl className="grid grid-cols-2 gap-3 border-y border-hairline px-4 py-3 sm:grid-cols-3">
          <Stat
            className="col-span-2 sm:col-span-1"
            label="Last heartbeat"
            value={
              health.lastHeartbeat ? (
                <time dateTime={health.lastHeartbeat} title={formatDateTime(health.lastHeartbeat)}>
                  {formatRelative(health.lastHeartbeat)}
                </time>
              ) : "Never"
            }
          />
          <Stat label="Sent, 24 hours" value={health.sent24h} />
          <Stat
            label="Failed, 24 hours"
            value={
              health.failed24h > 0 ? (
                <strong className="font-semibold text-danger">{health.failed24h}</strong>
              ) : health.failed24h
            }
          />
        </dl>

        <div className="border-b border-hairline px-4 py-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <RunChartLegend />
            <div
              role="group"
              aria-label="Run time window"
              className="flex flex-wrap items-center gap-0.5 rounded-control border border-hairline bg-raised p-0.5"
            >
              {HEALTH_WINDOWS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={window === option}
                  onClick={() => setWindow(option)}
                  className={`min-h-11 rounded-control px-2.5 py-1 sm:min-h-0 text-xs font-medium transition-colors ${
                    window === option
                      ? "bg-surface text-ink shadow-sm"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {HEALTH_WINDOW_LABEL[option]}
                </button>
              ))}
            </div>
          </div>

          <RunLineChart series={series} window={window} />

          {loading || error ? (
            <div className="mt-1 flex items-center justify-between gap-2 text-[0.6875rem] text-muted">
              <span role="status">{loading ? "Refreshing runs" : null}</span>
              {error ? (
                <span role="alert" className="text-danger">
                  {error}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="px-4 py-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-ink">Open errors</h3>
            <span className={errors.length ? "text-xs font-medium tabular-nums text-danger" : "text-xs tabular-nums text-muted"}>
              {errors.length} {errors.length === 1 ? "error" : "errors"}
            </span>
          </div>
          {errors.length === 0 ? (
            <EmptyState compact icon={CircleCheck} title="No open errors." />
          ) : (
            <ul className="divide-y divide-hairline">
              {errors.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-start justify-between gap-2 py-3 wrap-anywhere first:pt-0 last:pb-0 sm:flex-nowrap"
                >
                  <div className="min-w-0 sm:flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono text-[0.6875rem] text-danger">{event.code}</code>
                      <Badge tone={SEVERITY_TONE[event.severity]}>{event.severity}</Badge>
                      {event.module ? (
                        <span className="text-xs text-muted">{event.module}</span>
                      ) : null}
                      {event.workflow ? (
                        <span className="text-xs text-muted">{event.workflow}</span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-ink">{event.message}</p>
                    <p className="mt-0.5 text-[0.6875rem] text-muted">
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
