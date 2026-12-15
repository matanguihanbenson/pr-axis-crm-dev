"use client";

import { useState, type PointerEvent } from "react";
import { ChartColumn } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import type { HealthWindow, RunSeries } from "@/lib/modules/health";
import { cn } from "@/lib/utils/cn";

const WIDTH = 240;
const HEIGHT = 56;
const PADDING = 4;
const MAX_AXIS_LABELS = 8;
const GRID_LEVELS = [0.25, 0.5, 0.75, 1] as const;

const LINES = [
  { key: "successful", label: "Successful", className: "text-ok" },
  { key: "failed", label: "Failed", className: "text-danger" },
  { key: "slow", label: "Slow", className: "text-warn" },
] as const;

/** The three run lines, so both chart surfaces use one legend. */
export function RunChartLegend({
  slowLabel = "Slow",
  className,
}: {
  slowLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3 text-[0.6875rem]", className)}>
      {LINES.map((line) => (
        <span key={line.key} className={`inline-flex items-center gap-1.5 ${line.className}`}>
          <span aria-hidden="true" className="h-0 w-4 border-t border-dashed border-current" />
          <span className="text-muted">{line.key === "slow" ? slowLabel : line.label}</span>
        </span>
      ))}
    </div>
  );
}

function axisIndexes(count: number): number[] {
  if (count <= MAX_AXIS_LABELS) {
    return Array.from({ length: count }, (_, index) => index);
  }
  const indexes = new Set<number>();
  for (let label = 0; label < MAX_AXIS_LABELS; label += 1) {
    indexes.add(Math.round((label * (count - 1)) / (MAX_AXIS_LABELS - 1)));
  }
  return [...indexes].sort((a, b) => a - b);
}

/** The dotted run chart. Shared by the module cards and the client health card. */
export function RunLineChart({
  series,
  window,
}: {
  series: RunSeries;
  window: HealthWindow;
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const buckets = series.buckets;
  const count = buckets.length;
  const hovered = hoveredIndex === null ? null : (buckets[hoveredIndex] ?? null);
  const maximum = Math.max(
    1,
    ...buckets.flatMap((bucket) => [
      bucket.successful,
      bucket.failed,
      bucket.slow,
    ]),
  );
  const x = (index: number) =>
    count <= 1 ? WIDTH / 2 : (index / (count - 1)) * WIDTH;
  const y = (value: number) =>
    HEIGHT - PADDING - (value / maximum) * (HEIGHT - PADDING * 2);

  if (count === 0) {
    return (
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2 text-[0.625rem] text-muted">
          <span>Runs</span>
          <span>No runs</span>
        </div>
        <div className="mt-1">
          <EmptyState compact icon={ChartColumn} title="No runs in this window" />
        </div>
      </div>
    );
  }

  const ticks = axisIndexes(count);
  const total = hovered
    ? hovered.successful + hovered.failed + hovered.slow
    : 0;
  const tooltipLeft = Math.min(
    82,
    Math.max(18, ((hoveredIndex ?? 0) / Math.max(1, count - 1)) * 100),
  );

  function move(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    const index = Math.round(ratio * (count - 1));
    setHoveredIndex(Math.min(count - 1, Math.max(0, index)));
  }

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 text-[0.625rem] text-muted">
        <span>Runs</span>
        <span className="tabular-nums">
          {series.total === 0 ? "No runs" : `${series.total} total`}
        </span>
      </div>

      <div
        className="relative z-10 mt-1 cursor-crosshair"
        onPointerMove={move}
        onPointerLeave={() => setHoveredIndex(null)}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="h-14 w-full"
          role="img"
          aria-label={`${window} runs: ${series.successful} successful, ${series.failed} failed, ${series.slow} slow.`}
        >
          <g
            stroke="currentColor"
            className="text-muted/20"
            strokeWidth={1.5}
            strokeDasharray="2 4"
          >
            {GRID_LEVELS.map((level) => (
              <line
                key={level}
                x1={0}
                y1={y(maximum * level)}
                x2={WIDTH}
                y2={y(maximum * level)}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
          <line
            x1={0}
            y1={HEIGHT - 0.5}
            x2={WIDTH}
            y2={HEIGHT - 0.5}
            stroke="currentColor"
            className="text-hairline"
            vectorEffect="non-scaling-stroke"
          />
          {series.total > 0
            ? LINES.map((line) => (
                <polyline
                  key={line.key}
                  points={buckets
                    .map(
                      (bucket, index) =>
                        `${x(index)},${y(bucket[line.key])}`,
                    )
                    .join(" ")}
                  fill="none"
                  stroke="currentColor"
                  className={line.className}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))
            : null}
          {hoveredIndex === null ? null : (
            <line
              x1={x(hoveredIndex)}
              y1={0}
              x2={x(hoveredIndex)}
              y2={HEIGHT}
              stroke="currentColor"
              className="text-muted/50"
              strokeWidth={1}
              strokeDasharray="2 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {hovered ? (
          <div
            role="tooltip"
            className="pointer-events-none absolute bottom-full z-20 mb-2 w-44 -translate-x-1/2 rounded-control border border-hairline bg-raised p-2 shadow-lg"
            style={{ left: `${tooltipLeft}%` }}
          >
            <p className="text-[0.625rem] font-semibold text-ink">{hovered.label}</p>
            <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-[0.625rem]">
              <dt className="text-muted">Total runs</dt>
              <dd className="text-right font-semibold tabular-nums text-ink">
                {total}
              </dd>
              {LINES.map((line) => (
                <div key={line.key} className="contents">
                  <dt className="flex items-center gap-1.5 text-muted">
                    <span
                      aria-hidden
                      className={`h-1.5 w-1.5 rounded-full bg-current ${line.className}`}
                    />
                    {line.label}
                  </dt>
                  <dd className="text-right tabular-nums text-ink">
                    {hovered[line.key]}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </div>

      <div className="relative mt-0.5 h-3 text-[0.5625rem] text-muted">
        {ticks.map((index) => {
          const bucket = buckets[index];
          if (!bucket) return null;
          const align =
            index === 0
              ? "translate-x-0"
              : index === count - 1
                ? "-translate-x-full"
                : "-translate-x-1/2";
          return (
            <span
              key={bucket.startsAt}
              className={`absolute top-0 whitespace-nowrap ${align}`}
              style={{ left: `${(index / Math.max(1, count - 1)) * 100}%` }}
            >
              {bucket.axisLabel}
            </span>
          );
        })}
      </div>
    </div>
  );
}
