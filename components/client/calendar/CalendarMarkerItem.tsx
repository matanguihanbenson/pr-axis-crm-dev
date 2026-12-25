import Link from "next/link";
import type { CalendarMarker } from "@/lib/calendar-markers";

export function CalendarMarkerItem({
  marker,
  compact = false,
}: {
  marker: CalendarMarker;
  compact?: boolean;
}) {
  const title = [marker.label, marker.detail, marker.amountWords, marker.overdueWords]
    .filter(Boolean)
    .join(" · ");

  if (compact) {
    return (
      <Link
        href={marker.href}
        title={title}
        aria-label={title}
        className="pointer-events-auto flex min-h-11 w-full min-w-0 flex-col rounded-control px-0.5 py-0.5 text-left text-[0.625rem] leading-tight text-ink hover:bg-raised hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent md:min-h-0"
      >
        <span className="flex w-full min-w-0 flex-wrap items-baseline justify-between gap-x-1">
          <span className="min-w-0 break-words">{marker.label}</span>
          {marker.amountWords ? (
            <span className="shrink-0 font-medium tabular-nums">{marker.amountWords}</span>
          ) : null}
        </span>
        {marker.overdueWords ? (
          <span className="font-medium text-danger">{marker.overdueWords}</span>
        ) : null}
      </Link>
    );
  }

  return (
    <Link
      href={marker.href}
      className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-control border border-hairline px-3 py-2 text-sm hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-ink wrap-anywhere">{marker.label}</span>
        {marker.detail ? (
          <span className="block text-xs text-muted wrap-anywhere">{marker.detail}</span>
        ) : null}
        {marker.overdueWords ? (
          <span className="block text-xs font-medium text-danger">{marker.overdueWords}</span>
        ) : null}
      </span>
      {marker.amountWords ? (
        <span className="shrink-0 text-sm font-medium tabular-nums text-ink">
          {marker.amountWords}
        </span>
      ) : null}
    </Link>
  );
}
