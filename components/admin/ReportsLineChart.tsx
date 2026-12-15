"use client";

import { useState, type PointerEvent } from "react";
import { ChartColumn } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";

const WIDTH = 240;
const HEIGHT = 72;
const PADDING = 4;
const GRID_LEVELS = [0.25, 0.5, 0.75, 1] as const;

export type ReportsChartPoint = {
  key: string;
  label: string;
  shortLabel: string;
  value: number;
};

function formatValue(value: number, format: "currency" | "number", currency?: string): string {
  if (format === "number") return new Intl.NumberFormat("en-US").format(value);
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency ?? "PHP",
      minimumFractionDigits: value % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(value / 100);
  } catch {
    return `${currency ?? "PHP"} ${(value / 100).toFixed(2)}`;
  }
}

/** The admin report line, drawn in the same dotted style as RunLineChart. */
export function ReportsLineChart({
  label,
  points,
  totalLabel,
  ariaLabel,
  format,
  currency,
  emptyTitle,
  emptyDescription,
}: {
  label: string;
  points: ReportsChartPoint[];
  totalLabel: string;
  ariaLabel: string;
  format: "currency" | "number";
  currency?: string;
  emptyTitle: string;
  emptyDescription: string;
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const hasData = points.some((point) => point.value > 0);

  if (!hasData) {
    return (
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2 text-[0.625rem] text-muted">
          <span>{label}</span>
          <span>No data</span>
        </div>
        <div className="mt-1">
          <EmptyState compact icon={ChartColumn} title={emptyTitle} description={emptyDescription} />
        </div>
      </div>
    );
  }

  const count = points.length;
  const hovered = hoveredIndex === null ? null : (points[hoveredIndex] ?? null);
  const maximum = Math.max(1, ...points.map((point) => point.value));
  const x = (index: number) => (count <= 1 ? WIDTH / 2 : (index / (count - 1)) * WIDTH);
  const y = (value: number) => HEIGHT - PADDING - (value / maximum) * (HEIGHT - PADDING * 2);
  const tooltipLeft = Math.min(82, Math.max(18, ((hoveredIndex ?? 0) / Math.max(1, count - 1)) * 100));

  function move(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    const index = Math.round(ratio * (count - 1));
    setHoveredIndex(Math.min(count - 1, Math.max(0, index)));
  }

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 text-[0.625rem] text-muted">
        <span>{label}</span>
        <span className="tabular-nums">{totalLabel}</span>
      </div>

      <div
        className="relative z-10 mt-1 cursor-crosshair"
        onPointerMove={move}
        onPointerLeave={() => setHoveredIndex(null)}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="h-20 w-full"
          role="img"
          aria-label={ariaLabel}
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
          <polyline
            points={points.map((point, index) => `${x(index)},${y(point.value)}`).join(" ")}
            fill="none"
            stroke="currentColor"
            className="text-accent"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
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
            className="pointer-events-none absolute bottom-full z-20 mb-2 w-40 -translate-x-1/2 rounded-control border border-hairline bg-raised p-2 shadow-lg"
            style={{ left: `${tooltipLeft}%` }}
          >
            <p className="text-[0.625rem] font-semibold text-ink">{hovered.label}</p>
            <p className="mt-1 text-[0.625rem] tabular-nums text-muted">
              {formatValue(hovered.value, format, currency)}
            </p>
          </div>
        ) : null}
      </div>

      <div className="relative mt-0.5 h-3 text-[0.5625rem] text-muted">
        {points.map((point, index) => {
          const align =
            index === 0
              ? "translate-x-0"
              : index === count - 1
                ? "-translate-x-full"
                : "-translate-x-1/2";
          return (
            <span
              key={point.key}
              className={`absolute top-0 whitespace-nowrap ${align}`}
              style={{ left: `${(index / Math.max(1, count - 1)) * 100}%` }}
            >
              {point.shortLabel}
            </span>
          );
        })}
      </div>
    </div>
  );
}
