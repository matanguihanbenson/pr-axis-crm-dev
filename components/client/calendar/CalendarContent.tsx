import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { STATUS_TONE, statusLegendLabel } from "@/features/appointment/schedule";
import { addDays } from "@/lib/booking";
import { CALENDAR_EMPTY, freeSlotWords, type CalendarDay, type CalendarWeek } from "@/lib/db/calendar-content";
import { formatDate } from "@/lib/utils/format";
import { DEFAULT_WORK_WORD, workWords } from "@/lib/visit-words";

export function WeekAgenda({ week, selected, canBook, editHref, workWord = DEFAULT_WORK_WORD }: {
  week: CalendarWeek;
  selected: CalendarDay | null;
  canBook: boolean;
  /** The calendar form for one work item, or undefined where nothing may write. */
  editHref?: (id: string) => string;
  workWord?: unknown;
}) {
  const words = workWords(workWord);
  const first = week.days[0];
  if (!first) return null;
  const day = selected ?? first;
  const { counts } = week;
  const href = (key: string) => `/calendar?week=${week.from}&day=${key}`;
  const otherDays = week.days.filter((item) => item.key !== day.key && item.blocks.length);

  return (
    <section className="@container space-y-4">
      <Card>
        <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-3">
          <nav aria-label="Week navigation" className="flex min-w-0 flex-1 items-center gap-2">
            <Button size="sm" iconOnly aria-label="Previous week" href={`/calendar?week=${addDays(week.from, -7)}`} icon={<ChevronLeft aria-hidden />} />
            <h2 className="text-center text-sm font-semibold text-ink">
              {first.label} – {formatDate(week.to, "UTC")}
            </h2>
            <Button size="sm" iconOnly aria-label="Next week" href={`/calendar?week=${addDays(week.from, 7)}`} icon={<ChevronRight aria-hidden />} />
          </nav>
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-muted">
            {counts.visits ? (
              <>
                <strong className="text-ink">{counts.visits} {counts.visits === 1 ? words.lowerOne : words.lowerMany}</strong>
                {counts.confirmed} confirmed or completed · {counts.noShow} no-show · {counts.cancelled} canceled
              </>
            ) : CALENDAR_EMPTY.week}
          </p>
        </header>
        <nav aria-label="Select a day" className="grid grid-cols-7 divide-x divide-hairline border-t border-hairline">
          {week.days.map((item) => {
            const current = day.key === item.key;
            const count = item.blocks.length;
            return (
              <Link
                key={item.key}
                href={href(item.key)}
                scroll={false}
                aria-current={current ? "date" : undefined}
                aria-label={`${item.weekday}, ${item.label}${item.isToday ? ", today" : ""}, ${count} ${count === 1 ? words.lowerOne : words.lowerMany}`}
                className={`grid min-w-0 justify-items-center gap-1 border-b-2 py-3 text-xs tabular-nums hover:bg-raised ${current ? "border-b-accent bg-raised text-ink" : "border-b-transparent text-muted"}`}
              >
                <p className={item.isToday ? "font-semibold text-accent" : ""}>{item.weekday.slice(0, 3)}</p>
                <time dateTime={item.key} className="text-base font-semibold text-ink">{Number(item.key.slice(-2))}</time>
                <p className={count ? "font-semibold text-accent" : "text-muted"}>{count || "·"}</p>
              </Link>
            );
          })}
        </nav>
      </Card>
      <section className={`grid items-start gap-4 ${otherDays.length ? "@4xl:grid-cols-3" : ""}`}>
        <Card className={otherDays.length ? "@4xl:col-span-2" : undefined}>
          <CardHeader
            title={`${day.weekday}, ${day.label}${day.isToday ? " · Today" : ""}`}
            icon={<CalendarDays className="size-4" aria-hidden />}
            description={freeSlotWords(day)}
          />
          <CardBody flush className="border-t border-hairline">
            {day.blocks.length === 0 ? (
              <p className="px-4 py-5 text-sm text-muted">{CALENDAR_EMPTY.day}</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {day.blocks.map((block) => (
                  <li key={block.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                    <p className="flex items-center gap-1.5 text-xs font-medium tabular-nums text-ink @2xl:w-44">
                      <Clock className="size-3.5 text-muted" aria-hidden />{block.timeRange}
                    </p>
                    <section className="min-w-36 flex-1 wrap-anywhere">
                      <Link href={block.href} className="font-medium text-ink hover:text-accent">{block.name}</Link>
                      <p className="text-xs text-muted">
                        <span>{block.method}</span>
                        {block.methodLink ? (
                          <>
                            {" · "}
                            <a
                              href={block.methodLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium text-accent underline underline-offset-2"
                            >
                              Join call
                            </a>
                          </>
                        ) : null}
                        {block.place ? <>{" · "}{block.place}</> : null}
                        {" · "}{block.bookedAgo}
                      </p>
                      {block.staffName ? (
                        <p className="text-xs text-muted">Handled by {block.staffName}</p>
                      ) : null}
                    </section>
                    <Badge tone={STATUS_TONE[block.status]}>{statusLegendLabel(block.status)}</Badge>
                    {canBook && <Link className="text-xs text-accent hover:underline" href={`/booking/details/${block.appointmentId}`}>View booking</Link>}
                    {editHref && <Link className="text-xs text-accent hover:underline" href={editHref(block.appointmentId)}>Edit</Link>}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        {otherDays.length > 0 && (
          <Card>
            <CardHeader title="Other booked days" description={week.busiest ? `Busiest day · ${week.busiest.label}` : undefined} />
            <ul className="divide-y divide-hairline border-t border-hairline">
              {otherDays.map((item) => (
                <li key={item.key}>
                  <Link href={href(item.key)} scroll={false} className="flex items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-raised">
                    <p className="text-ink">{item.weekday} · {item.label}</p>
                    <p className="text-xs text-muted">{item.blocks.length} {item.blocks.length === 1 ? words.lowerOne : words.lowerMany}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </section>
  );
}
