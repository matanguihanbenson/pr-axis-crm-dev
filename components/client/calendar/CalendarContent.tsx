import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { CalendarBlock, CalendarDay, CalendarWeek } from "@/lib/db/calendar-content";
import { CALENDAR_EMPTY, freeSlotWords } from "@/lib/db/calendar-content";

const STATUS_TONE: Record<CalendarBlock["status"], "neutral" | "ok" | "warn" | "danger"> = {
  booked: "neutral",
  confirmed: "ok",
  completed: "ok",
  no_show: "danger",
  cancelled: "warn",
};

const STATUS_WORD: Record<CalendarBlock["status"], string> = {
  booked: "Booked",
  confirmed: "Confirmed",
  completed: "Completed",
  no_show: "No-show",
  cancelled: "Cancelled",
};

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The week in words: what is booked, and the day that carries the most. */
export function WeekBand({ week }: { week: CalendarWeek }) {
  const { counts } = week;
  const sentence = `This week: ${plural(counts.visits, "visit", "visits")}, ${counts.confirmed} confirmed, ${plural(counts.noShow, "no-show", "no-shows")}, ${plural(counts.cancelled, "cancelled visit", "cancelled visits")}.`;
  const busiest = week.busiest
    ? `${week.busiest.label} is your busiest day, with ${plural(week.busiest.count, "visit", "visits")}.`
    : null;

  return (
    <Card className="mb-4">
      <CardHeader title="This week" />
      <CardBody className="border-t border-hairline">
        {counts.visits === 0 ? (
          <p className="text-sm text-muted">{CALENDAR_EMPTY.week}</p>
        ) : (
          <div className="space-y-1">
            <p className="text-sm text-ink">{sentence}</p>
            {busiest ? <p className="text-sm text-muted">{busiest}</p> : null}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export function WeekGrid({
  week,
  selectedKey,
  baseHref,
}: {
  week: CalendarWeek;
  selectedKey: string | null;
  baseHref: string;
}) {
  const nothing = week.counts.visits === 0;
  if (nothing) {
    return (
      <Card>
        <CardBody>
          <p className="text-sm text-muted">{CALENDAR_EMPTY.page}</p>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {week.days.map((day) => (
        <Card key={day.key}>
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                {day.weekday} {day.label}
                {day.isToday ? <Badge tone="ok">Today</Badge> : null}
              </span>
            }
            description={plural(day.blocks.length, "visit", "visits")}
            action={
              <Link
                href={`${baseHref}${baseHref.includes("?") ? "&" : "?"}day=${day.key}`}
                aria-current={selectedKey === day.key ? "true" : undefined}
                className="flex min-h-11 items-center px-2 text-xs text-accent hover:underline"
              >
                {selectedKey === day.key ? "Open" : "See day"}
              </Link>
            }
          />
          <CardBody className="space-y-2 border-t border-hairline">
            {day.blocks.length === 0 ? (
              <p className="text-sm text-muted">{CALENDAR_EMPTY.day}</p>
            ) : (
              day.blocks.map((block) => (
                <Link
                  key={block.id}
                  href={block.href}
                  className="block min-h-11 rounded-control border border-hairline p-2 hover:bg-raised"
                >
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-ink">{block.name}</span>
                    <Badge tone={STATUS_TONE[block.status]}>{STATUS_WORD[block.status]}</Badge>
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {block.method} · {block.timeRange}
                  </span>
                  <span className="block text-xs text-muted">{block.bookedAgo}</span>
                </Link>
              ))
            )}
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

export function DaySide({ day }: { day: CalendarDay }) {
  return (
    <Card>
      <CardHeader
        title={day.weekday ? `${day.weekday} ${day.label}` : day.label}
        description={freeSlotWords(day)}
      />
      <CardBody className="border-t border-hairline">
        {day.blocks.length === 0 ? (
          <p className="text-sm text-muted">{CALENDAR_EMPTY.day}</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {day.blocks.map((block) => (
              <li key={block.id}>
                <Link
                  href={block.href}
                  className="flex min-h-11 flex-wrap items-baseline justify-between gap-2 py-2 text-sm hover:text-accent"
                >
                  <span className="min-w-0 truncate font-medium text-ink">{block.name}</span>
                  <span className="text-xs text-muted">
                    {block.timeRange} · {block.method}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
