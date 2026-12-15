"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { loadCalendarWeekAction } from "@/app/(client)/calendar/actions";
import { STATUS_TONE, statusLegendLabel } from "@/features/appointment/schedule";
import { addDays } from "@/lib/booking";
import { CALENDAR_EMPTY, freeSlotWords, type CalendarDay, type CalendarWeek } from "@/lib/db/calendar-content";
import { formatDate } from "@/lib/utils/format";
import { DEFAULT_WORK_WORD, workWords } from "@/lib/visit-words";

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

type WeekResult = { week: CalendarWeek | null; error?: string };

function weekHref(from: string) {
  return `/calendar?week=${from}`;
}

function dayHref(from: string, key: string) {
  return `/calendar?week=${from}&day=${key}`;
}

function isPlainClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function WeekAgenda({
  week: initialWeek,
  selected: initialSelected,
  canBook,
  editable = false,
  workWord = DEFAULT_WORK_WORD,
}: {
  week: CalendarWeek;
  selected: CalendarDay | null;
  canBook: boolean;
  /** Whether the calendar form can edit one work item. */
  editable?: boolean;
  workWord?: unknown;
}) {
  const words = workWords(workWord);
  const router = useRouter();
  const initialSelectedKey = initialSelected?.key ?? initialWeek.days[0]?.key ?? "";
  const [currentWeek, setCurrentWeek] = useState(initialWeek);
  const [selectedKey, setSelectedKey] = useState(initialSelectedKey);
  const [loadingWeek, setLoadingWeek] = useState(false);
  const [weekError, setWeekError] = useState<string | null>(null);

  const cacheRef = useRef(new Map<string, CalendarWeek>([[initialWeek.from, initialWeek]]));
  const inflightRef = useRef(new Map<string, Promise<WeekResult>>());
  const navSeq = useRef(0);
  const lastInitial = useRef({ from: initialWeek.from, selectedKey: initialSelectedKey });

  function loadWeek(from: string): Promise<WeekResult> {
    const cached = cacheRef.current.get(from);
    if (cached) return Promise.resolve({ week: cached });
    const pending = inflightRef.current.get(from);
    if (pending) return pending;

    const request = loadCalendarWeekAction({ week: from })
      .then((result): WeekResult => {
        if (!result.ok) return { week: null, error: result.error };
        cacheRef.current.set(from, result.week);
        return { week: result.week };
      })
      .catch((): WeekResult => ({
        week: null,
        error: "The calendar week could not load. Try again.",
      }))
      .finally(() => {
        inflightRef.current.delete(from);
      });
    inflightRef.current.set(from, request);
    return request;
  }

  function showWeek(next: CalendarWeek, preferredDay?: string | null) {
    setCurrentWeek(next);
    setSelectedKey(
      preferredDay && next.days.some((item) => item.key === preferredDay)
        ? preferredDay
        : (next.days[0]?.key ?? ""),
    );
  }

  function selectDay(key: string) {
    setSelectedKey(key);
    window.history.replaceState(window.history.state, "", dayHref(currentWeek.from, key));
  }

  async function goToWeek(delta: number) {
    const target = addDays(currentWeek.from, delta);
    const cached = cacheRef.current.get(target);
    if (cached) {
      setWeekError(null);
      showWeek(cached);
      window.history.pushState(window.history.state, "", weekHref(target));
      return;
    }

    const seq = ++navSeq.current;
    setLoadingWeek(true);
    setWeekError(null);
    const result = await loadWeek(target);
    if (seq !== navSeq.current) return;
    setLoadingWeek(false);
    if (!result.week) {
      setWeekError(result.error ?? "The calendar week could not load. Try again.");
      return;
    }
    showWeek(result.week);
    window.history.pushState(window.history.state, "", weekHref(target));
  }

  useEffect(() => {
    cacheRef.current.set(initialWeek.from, initialWeek);
    const previous = lastInitial.current;
    lastInitial.current = { from: initialWeek.from, selectedKey: initialSelectedKey };
    setCurrentWeek(initialWeek);
    if (previous.from !== initialWeek.from || previous.selectedKey !== initialSelectedKey) {
      setSelectedKey(
        initialSelectedKey && initialWeek.days.some((item) => item.key === initialSelectedKey)
          ? initialSelectedKey
          : (initialWeek.days[0]?.key ?? ""),
      );
    }
  }, [initialWeek, initialSelectedKey]);

  useEffect(() => {
    for (const target of [addDays(currentWeek.from, -7), addDays(currentWeek.from, 7)]) {
      void loadWeek(target);
    }
  }, [currentWeek.from]);

  useEffect(() => {
    const index = currentWeek.days.findIndex((item) => item.key === selectedKey);
    for (const offset of [-1, 1]) {
      const adjacent = currentWeek.days[index + offset];
      if (adjacent) router.prefetch(dayHref(currentWeek.from, adjacent.key));
    }
  }, [currentWeek, selectedKey, router]);

  useEffect(() => {
    let cancelled = false;
    async function onPopState() {
      const params = new URLSearchParams(window.location.search);
      const from = params.get("week");
      if (!from || !DAY_KEY.test(from)) {
        router.refresh();
        return;
      }
      const day = params.get("day");
      const cached = cacheRef.current.get(from);
      if (cached) {
        showWeek(cached, day);
        return;
      }

      const seq = ++navSeq.current;
      setLoadingWeek(true);
      setWeekError(null);
      const result = await loadWeek(from);
      if (cancelled || seq !== navSeq.current) return;
      setLoadingWeek(false);
      if (!result.week) {
        setWeekError(result.error ?? "The calendar week could not load. Try again.");
        return;
      }
      showWeek(result.week, day);
    }
    window.addEventListener("popstate", onPopState);
    return () => {
      cancelled = true;
      window.removeEventListener("popstate", onPopState);
    };
  }, [router]);

  const first = currentWeek.days[0];
  if (!first) return null;
  const day = currentWeek.days.find((item) => item.key === selectedKey) ?? initialSelected ?? first;
  const { counts } = currentWeek;
  const editHref = editable
    ? (id: string) => `/calendar?week=${currentWeek.from}&day=${day.key}&edit=${id}`
    : undefined;
  const otherDays = currentWeek.days.filter((item) => item.key !== day.key && item.blocks.length);

  function chooseDay(event: React.MouseEvent<HTMLAnchorElement>, key: string) {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    selectDay(key);
  }

  return (
    <section aria-busy={loadingWeek} className="@container space-y-4">
      <Card>
        <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-3">
          <nav aria-label="Week navigation" className="flex min-w-0 flex-1 items-center gap-2">
            <Button
              size="sm"
              iconOnly
              aria-label="Previous week"
              href={weekHref(addDays(currentWeek.from, -7))}
              onClick={(event) => {
                if (!isPlainClick(event)) return;
                event.preventDefault();
                void goToWeek(-7);
              }}
              icon={<ChevronLeft aria-hidden />}
            />
            <h2 className="text-center text-sm font-semibold text-ink">
              {first.label} – {formatDate(currentWeek.to, "UTC")}
            </h2>
            <Button
              size="sm"
              iconOnly
              aria-label="Next week"
              href={weekHref(addDays(currentWeek.from, 7))}
              onClick={(event) => {
                if (!isPlainClick(event)) return;
                event.preventDefault();
                void goToWeek(7);
              }}
              icon={<ChevronRight aria-hidden />}
            />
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
        {weekError ? (
          <p role="alert" className="px-3 pb-3 text-xs text-danger">
            {weekError}
          </p>
        ) : null}
        <nav aria-label="Select a day" className="grid grid-cols-7 divide-x divide-hairline border-t border-hairline">
          {currentWeek.days.map((item) => {
            const current = day.key === item.key;
            const count = item.blocks.length;
            return (
              <a
                key={item.key}
                href={dayHref(currentWeek.from, item.key)}
                onClick={(event) => chooseDay(event, item.key)}
                aria-current={current ? "date" : undefined}
                aria-label={`${item.weekday}, ${item.label}${item.isToday ? ", today" : ""}, ${count} ${count === 1 ? words.lowerOne : words.lowerMany}`}
                className={`grid min-w-0 justify-items-center gap-1 border-b-2 py-3 text-xs tabular-nums hover:bg-raised ${current ? "border-b-accent bg-raised text-ink" : "border-b-transparent text-muted"}`}
              >
                <p className={item.isToday ? "font-semibold text-accent" : ""}>{item.weekday.slice(0, 3)}</p>
                <time dateTime={item.key} className="text-base font-semibold text-ink">{Number(item.key.slice(-2))}</time>
                <p className={count ? "font-semibold text-accent" : "text-muted"}>{count || "·"}</p>
              </a>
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
                      <a href={block.href} className="font-medium text-ink hover:text-accent">{block.name}</a>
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
                    {canBook && <a className="text-xs text-accent hover:underline" href={`/booking/details/${block.appointmentId}`}>View booking</a>}
                    {editHref && <a className="text-xs text-accent hover:underline" href={editHref(block.appointmentId)}>Edit</a>}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        {otherDays.length > 0 && (
          <Card>
            <CardHeader title="Other booked days" description={currentWeek.busiest ? `Busiest day · ${currentWeek.busiest.label}` : undefined} />
            <ul className="divide-y divide-hairline border-t border-hairline">
              {otherDays.map((item) => (
                <li key={item.key}>
                  <a
                    href={dayHref(currentWeek.from, item.key)}
                    onClick={(event) => chooseDay(event, item.key)}
                    className="flex items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-raised"
                  >
                    <p className="text-ink">{item.weekday} · {item.label}</p>
                    <p className="text-xs text-muted">{item.blocks.length} {item.blocks.length === 1 ? words.lowerOne : words.lowerMany}</p>
                  </a>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </section>
  );
}
