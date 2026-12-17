import Link from "next/link";

export function ReportRangeLine({
  title,
  clearHref,
  filter,
}: {
  title: string;
  clearHref: string;
  filter?: { label: string; href: string };
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-card border border-hairline bg-surface px-4 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-sm text-ink">
          Report range: <span className="font-medium">{title}</span>
        </p>
        {filter ? (
          <Link
            href={filter.href}
            aria-label={`Remove ${filter.label} filter`}
            className="touch-target inline-flex items-center gap-1 rounded-control border border-hairline px-2 py-1 text-xs text-muted hover:text-ink"
          >
            {filter.label}
            <span aria-hidden>×</span>
          </Link>
        ) : null}
      </div>
      <Link
        href={clearHref}
        className="touch-target inline-flex items-center text-xs font-medium text-accent underline-offset-2 hover:underline"
      >
        Clear report range
      </Link>
    </div>
  );
}
