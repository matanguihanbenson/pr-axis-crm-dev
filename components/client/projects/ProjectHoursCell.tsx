import { formatHours, type ProjectTimeTotals } from "@/lib/time-entries";

/** Total logged hours and this week's hours for one Projects list row. */
export function ProjectHoursCell({ totals }: { totals?: ProjectTimeTotals }) {
  const totalMinutes = totals?.totalMinutes ?? 0;
  const weekMinutes = totals?.weekMinutes ?? 0;
  if (totalMinutes <= 0) {
    return <span className="text-muted">No time yet</span>;
  }
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums text-muted">
      <span className="font-medium text-ink">{formatHours(totalMinutes)} total</span>
      <span className="text-xs">{formatHours(weekMinutes)} this week</span>
    </span>
  );
}
