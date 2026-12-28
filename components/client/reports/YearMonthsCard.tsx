import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { YEAR_MONTHS, type YearMonthFacts } from "@/lib/year-months";

/**
 * A bar on the same 0 to 100 scale for both sides of the year. It is painted
 * with the theme colours rather than a native progress fill, because the
 * native fill ignores the theme accent and stayed green in every theme.
 */
function Bar({ percent, tone, label }: { percent: number; tone: "in" | "out"; label: string }) {
  const width = Math.min(100, Math.max(0, Math.round(percent)));
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={width}
      className="block h-2 w-full overflow-hidden rounded-[4px] bg-hairline"
    >
      <span
        className={`block h-full rounded-[4px] ${tone === "in" ? "bg-accent" : "bg-muted"}`}
        style={{ width: `${width}%` }}
      />
    </span>
  );
}

/** The year in twelve rows, per currency, read without a mouse. */
export function YearMonthsCard({ data }: { data: YearMonthFacts }) {
  return (
    <Card>
      <CardHeader title={YEAR_MONTHS.title} />
      <CardBody className="space-y-4 border-t border-hairline pt-4">
        {data.empty ? (
          <p className="text-sm text-muted">{YEAR_MONTHS.empty}</p>
        ) : (
          data.currencies.map((entry) => (
            <section key={entry.currency} className="space-y-2" aria-label={entry.currency}>
              <p className="text-xs font-semibold text-ink">{entry.currency}</p>
              <ul className="space-y-2">
                {entry.rows.map((row) => (
                  <li key={row.key} className="flex min-w-0 items-center gap-2">
                    <span className="w-9 shrink-0 text-xs text-muted">{row.label.slice(0, 3)}</span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="sr-only">
                        {row.label}: money in {row.inWords}, money out {row.outWords}.
                      </span>
                      {row.inCents > 0 ? <Bar percent={row.inPercent} tone="in" label={row.inWords} /> : null}
                      {row.outCents > 0 ? (
                        <Bar percent={row.outPercent} tone="out" label={row.outWords} />
                      ) : null}
                    </span>
                    <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-ink">
                      {row.inWords}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">{YEAR_MONTHS.legendIn} is the stronger bar, {YEAR_MONTHS.legendOut.toLowerCase()} the quieter one.</p>
              <p className="text-sm text-ink wrap-anywhere">{entry.best}</p>
              {entry.heaviest ? (
                <p className="text-sm text-ink wrap-anywhere">{entry.heaviest}</p>
              ) : null}
            </section>
          ))
        )}
      </CardBody>
    </Card>
  );
}
