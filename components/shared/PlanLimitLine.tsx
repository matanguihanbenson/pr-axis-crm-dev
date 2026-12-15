import { Button } from "@/components/ui/Button";
import type { PlanLimitLineModel } from "@/lib/limits";

/**
 * The shared plan line: quiet at 80% ("180 of 200 contacts used"), and a full
 * line with an upgrade press at the limit. The model comes from
 * readPlanLimitLine() or planLimitLine(); this file only renders it.
 */
export function PlanLimitLine({ line }: { line: PlanLimitLineModel | null }) {
  if (!line) return null;

  if (line.tone === "quiet") {
    return <p className="text-xs tabular-nums text-muted">{line.text}</p>;
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-hairline bg-raised px-3 py-2 text-xs text-ink"
    >
      <p className="min-w-0 flex-1">{line.text}</p>
      {line.showUpgrade ? (
        <Button href="/settings/plan" size="sm" variant="secondary">
          {line.upgradeLabel ?? "Upgrade"}
        </Button>
      ) : null}
    </div>
  );
}
