import type { BoardSummary } from "@/lib/db/opportunities-board";

export function PipelineValueHeader({ summary }: { summary: BoardSummary }) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium tabular-nums text-ink">{summary.band}</p>
      {summary.noValueNote ? (
        <p className="text-xs text-muted">{summary.noValueNote}</p>
      ) : null}
    </div>
  );
}
