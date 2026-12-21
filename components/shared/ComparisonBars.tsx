import Link from "next/link";

type Bar = { key: string; label: string; count: number; href?: string };

export function ComparisonBars({
  rows,
  label,
  formatValue,
}: {
  rows: readonly Bar[];
  label: string;
  formatValue?: (value: number) => string;
}) {
  const largest = Math.max(1, ...rows.map((row) => row.count));

  return (
    <figure aria-label={label}>
      <dl className="space-y-3">
        {rows.map((row) => (
          <div key={row.key} className="flex flex-wrap items-baseline gap-y-1 text-xs">
            <dt className="min-w-0 flex-1 pr-2 wrap-anywhere text-ink">
              {row.href ? (
                <Link
                  href={row.href}
                  className="touch-target inline-flex min-h-11 items-center text-accent underline-offset-2 hover:underline focus-visible:underline"
                >
                  {row.label}
                </Link>
              ) : (
                row.label
              )}
            </dt>
            <dd className="contents">
              <strong className="text-right font-semibold tabular-nums text-ink">
                {formatValue ? formatValue(row.count) : row.count.toLocaleString("en-US")}
              </strong>
              <svg aria-hidden className="h-1.5 w-full flex-none rounded-full bg-raised">
                <rect width={`${(row.count / largest) * 100}%`} height="100%" className="fill-accent" />
              </svg>
            </dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}
