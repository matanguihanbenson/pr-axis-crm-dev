"use client";

import { useState } from "react";
import { Card, CardBody } from "@/components/ui/Card";
import { formatMoney } from "@/lib/utils/money";
import {
  MONEY_CALENDAR,
  calendarLeadingBlanks,
  type CalendarCell,
  type MoneyCalendarEvent,
  type MoneyCalendarMonth,
} from "@/lib/money-calendar";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function EventLine({ event }: { event: MoneyCalendarEvent }) {
  const label =
    event.kind === "in"
      ? MONEY_CALENDAR.panel.in
      : event.kind === "back"
        ? MONEY_CALENDAR.panel.back
        : MONEY_CALENDAR.panel.out;
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className="text-sm font-medium tabular-nums text-ink">
          {event.kind === "in" ? "" : "−"}
          {formatMoney(event.cents / 100, event.currency)}
        </p>
      </div>
      <p className="text-xs text-muted wrap-anywhere">
        {event.kind === "out" ? event.detail : event.clientName ?? MONEY_CALENDAR.panel.client}
        {event.kind !== "out" && event.detail ? ` · ${event.detail}` : ""}
      </p>
    </li>
  );
}

export function MoneyCalendarGrid({
  month,
  cells,
}: {
  month: MoneyCalendarMonth;
  cells: CalendarCell[];
}) {
  const [openDay, setOpenDay] = useState<string | null>(null);
  const blanks = calendarLeadingBlanks(month.from);
  const open = cells.find((cell) => cell.day === openDay) ?? null;

  return (
    <div className="space-y-4">
      <Card>
        <CardBody>
          <div className="grid grid-cols-7 gap-1 text-xs text-muted" aria-hidden>
            {WEEKDAYS.map((weekday) => (
              <span key={weekday} className="py-1 text-center">
                {weekday}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: blanks }, (_, index) => (
              <span key={`blank-${index}`} aria-hidden />
            ))}
            {cells.map((cell) => (
              <button
                key={cell.day}
                type="button"
                disabled={!cell.isMarked}
                aria-pressed={openDay === cell.day}
                aria-label={
                  cell.isMarked
                    ? `${cell.dayOfMonth}: ${cell.totalsWords.join(", ")}`
                    : `${cell.dayOfMonth}: ${MONEY_CALENDAR.emptyDay}`
                }
                onClick={() => setOpenDay(cell.isMarked ? cell.day : null)}
                className={`flex min-h-11 min-w-0 flex-col items-start gap-0.5 rounded-[4px] border p-1 text-left ${
                  cell.isMarked
                    ? "border-hairline bg-surface text-ink hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    : "border-transparent bg-transparent text-muted"
                } ${openDay === cell.day ? "outline-2 outline-offset-2 outline-accent" : ""}`}
              >
                <span className="text-xs font-medium tabular-nums">{cell.dayOfMonth}</span>
                {cell.isMarked ? (
                  <>
                    <span className="flex flex-wrap gap-x-1 text-xs leading-tight text-muted">
                      {cell.events.some((event) => event.kind === "in") ? (
                        <span>{MONEY_CALENDAR.marks.in}</span>
                      ) : null}
                      {cell.events.some((event) => event.kind === "back") ? (
                        <span>{MONEY_CALENDAR.marks.back}</span>
                      ) : null}
                      {cell.events.some((event) => event.kind === "out") ? (
                        <span>{MONEY_CALENDAR.marks.out}</span>
                      ) : null}
                    </span>
                    {/* A phone cell is about 38px wide, so the full amount
                        would stack one character per line. The marks stay, and
                        the day panel names every amount. */}
                    <span className="hidden text-xs leading-tight tabular-nums text-ink wrap-anywhere sm:block">
                      {cell.totalsWords.join(" · ")}
                    </span>
                  </>
                ) : null}
              </button>
            ))}
          </div>
        </CardBody>
      </Card>

      {open ? (
        <Card>
          <CardBody className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">{open.day}</h2>
              <button
                type="button"
                onClick={() => setOpenDay(null)}
                className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:underline"
              >
                {MONEY_CALENDAR.panel.close}
              </button>
            </div>
            <ul className="divide-y divide-hairline border-t border-hairline">
              {open.events.map((event) => (
                <EventLine key={event.id} event={event} />
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
