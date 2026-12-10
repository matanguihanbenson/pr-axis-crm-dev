import { DAYS, type BusinessHours, type DayHours } from "@/lib/onboarding-fields";

const DAY_MINUTES = 24 * 60;
const HOUR_MARKS = [
  { at: 0, label: "12am" },
  { at: 6, label: "6am" },
  { at: 12, label: "12pm" },
  { at: 18, label: "6pm" },
  { at: 24, label: "12am" },
] as const;

function minutes(time: string): number {
  const parts = time.split(":").map(Number);
  const hours = parts[0] ?? 0;
  const mins = parts[1] ?? 0;
  return (Number.isFinite(hours) ? hours : 0) * 60 + (Number.isFinite(mins) ? mins : 0);
}

function percent(value: number): number {
  return (value / DAY_MINUTES) * 100;
}

/** Open spans, splitting an overnight window at midnight. */
function openSpans(day: DayHours): Array<{ start: number; end: number }> {
  if (day.closed) return [];
  const start = minutes(day.open);
  const end = minutes(day.close);
  if (end === start) return [];
  if (end > start) return [{ start, end }];
  return [
    { start, end: DAY_MINUTES },
    { start: 0, end },
  ];
}

function tickLabel(index: number): string {
  const align =
    index === 0
      ? "translate-x-0"
      : index === HOUR_MARKS.length - 1
        ? "-translate-x-full"
        : "-translate-x-1/2";
  return align;
}

/** The business hours as a full width day track, with open hours filled white. */
export function BusinessHoursTimeline({ hours }: { hours: BusinessHours }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <span className="w-20 shrink-0" aria-hidden="true" />
        <div className="relative h-3 flex-1">
          {HOUR_MARKS.map((mark, index) => (
            <span
              key={`${mark.at}-${mark.label}`}
              className={`absolute top-0 text-[0.625rem] text-muted ${tickLabel(index)}`}
              style={{ left: `${(mark.at / 24) * 100}%` }}
            >
              {mark.label}
            </span>
          ))}
        </div>
        <span className="w-28 shrink-0" aria-hidden="true" />
      </div>

      {DAYS.map(({ key, label }) => {
        const day = hours[key];
        const spans = openSpans(day);
        return (
          <div key={key} className="flex items-center gap-3">
            <span className="w-20 shrink-0 text-xs text-muted">{label.slice(0, 3)}</span>
            <div
              className="relative h-6 flex-1 overflow-hidden rounded-control border border-hairline bg-ink/10"
              title={
                day.closed
                  ? `${label}: closed`
                  : `${label}: ${day.open} - ${day.close}`
              }
            >
              {[25, 50, 75].map((left) => (
                <span
                  key={left}
                  aria-hidden="true"
                  className="absolute inset-y-0 border-l border-hairline"
                  style={{ left: `${left}%` }}
                />
              ))}
              {spans.map((span) => (
                <span
                  key={`${span.start}-${span.end}`}
                  aria-hidden="true"
                  className="absolute inset-y-0 border border-ink/15 bg-white"
                  style={{
                    left: `${percent(span.start)}%`,
                    width: `${percent(span.end - span.start)}%`,
                  }}
                />
              ))}
            </div>
            <span className="w-28 shrink-0 text-right text-xs tabular-nums text-muted">
              {day.closed ? "Closed" : `${day.open} - ${day.close}`}
            </span>
          </div>
        );
      })}
    </div>
  );
}
