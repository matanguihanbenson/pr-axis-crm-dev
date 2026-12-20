import type { ReactNode } from "react";

export function PipelineStageHeading({
  stageName,
  summary,
  action,
  compact = false,
}: {
  stageName: string;
  summary: string | null;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-2">
      <div className="min-w-0">
        <h2
          className={
            compact
              ? "text-sm font-medium break-words text-ink"
              : "text-xs font-medium break-words text-ink"
          }
        >
          {stageName}
        </h2>
        {summary ? (
          <p className="mt-0.5 text-xs tabular-nums text-muted">{summary}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}
