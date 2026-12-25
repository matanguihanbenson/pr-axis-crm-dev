"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { CopyButton } from "@/components/shared/CopyButton";
import { EmptyState } from "@/components/shared/EmptyState";
import { Modal } from "@/components/shared/Modal";
import { Popover } from "@/components/shared/Popover";
import {
  CALENDAR_MARKER_COPY,
  calendarMarkerSlice,
  groupCalendarMarkers,
  type CalendarMarker,
} from "@/lib/calendar-markers";
import { cn } from "@/lib/utils/cn";
import type { Appointment } from "@/lib/db/types";
import { WEEKDAY_LABELS, monthRange, todayKey } from "@/lib/utils/calendar-week";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import {
  STATUS_ORDER,
  STATUS_TONE,
  appointmentDayKey,
  statusLabel,
  statusLegendLabel,
  type AppointmentStatusTone,
} from "@/features/appointment/schedule";
import { AppointmentDayPanel } from "./AppointmentDayPanel";
import { CalendarMarkerItem } from "./calendar/CalendarMarkerItem";

const DOT: Record<AppointmentStatusTone, string> = {
  neutral: "bg-muted",
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
};

const MAX_DOTS = 3;

function useIsWide() {
  const [isWide, setIsWide] = useState(true);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 48rem)");
    const sync = () => setIsWide(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  return isWide;
}

function dayAriaLabel(day: string, count: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(
    date,
  );
  const month = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(date);
  return `${weekday} ${date.getUTCDate()} ${month}, ${count} booking${count === 1 ? "" : "s"}`;
}

function dayHeading(day: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`));
}

/**
 * The month grid. Each in-month day is a button that opens that day's schedule
 * in an anchored popover, or in the shared modal where an anchored panel cannot
 * stay fully visible.
 */
export function AppointmentMonth({
  month,
  monthNav,
  appointments,
  upcoming,
  markers = [],
  names,
  timeZone,
  initialOpenDay,
  bookingHref,
  bookingLink,
  weekHref,
  editHref,
  isLoading = false,
  loadError = null,
  onRetry,
  onAppointmentSaved,
}: {
  month: string;
  /** The month title and its two arrows, rendered above the grid. */
  monthNav: ReactNode;
  appointments: Appointment[];
  /** The next few bookings from today, filled by the page. */
  upcoming: Appointment[];
  markers?: CalendarMarker[];
  names: Map<string, string>;
  timeZone?: string;
  initialOpenDay?: string;
  bookingHref: string | null;
  /** The tenant's booking link, when one is configured. */
  bookingLink: string | null;
  weekHref: string;
  /** The calendar form for one visit, or undefined where nothing may write. */
  editHref?: (id: string) => string;
  /** A month not yet in the client cache shows empty cells while it loads. */
  isLoading?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
  onAppointmentSaved?: (appointment: Appointment) => void;
}) {
  const { weeks, firstDay, lastDay } = monthRange(month);
  const [openDay, setOpenDay] = useState<string | null>(initialOpenDay ?? null);
  const lastOpenSeed = useRef({ month, day: initialOpenDay });
  const isWide = useIsWide();
  const today = todayKey();

  useEffect(() => {
    const previous = lastOpenSeed.current;
    if (previous.month === month && previous.day === initialOpenDay) return;
    lastOpenSeed.current = { month, day: initialOpenDay };
    setOpenDay(
      initialOpenDay && initialOpenDay.startsWith(`${month}-`) ? initialOpenDay : null,
    );
  }, [month, initialOpenDay]);

  const byDay = new Map<string, Appointment[]>();
  for (const appointment of appointments) {
    const key = appointmentDayKey(appointment);
    if (!key || key < firstDay || key > lastDay) continue;
    const day = byDay.get(key);
    if (day) day.push(appointment);
    else byDay.set(key, [appointment]);
  }
  const markersByDay = groupCalendarMarkers(markers);

  function renderCell(
    day: string,
    control: { isOpen: boolean; onClick: () => void; buttonRef?: Ref<HTMLButtonElement> },
  ) {
    const inMonth = day >= firstDay && day <= lastDay;
    const dayAppointments = inMonth ? (byDay.get(day) ?? []) : [];
    const shown = dayAppointments.slice(0, MAX_DOTS);
    const extra = dayAppointments.length - shown.length;
    const dayMarkers = inMonth ? (markersByDay.get(day) ?? []) : [];
    const markerSlice = calendarMarkerSlice(dayMarkers);
    const isToday = day === today;

    return (
      <div
        className={cn(
          "relative flex min-h-20 w-full flex-col items-start justify-between rounded-control border p-1 text-left md:min-h-24 md:p-2",
          inMonth ? "border-hairline text-ink" : "cursor-default border-transparent text-muted/50",
          inMonth && !isToday && "hover:bg-surface",
          inMonth && day < today && !isToday && "text-muted",
          isToday && "border-accent",
        )}
      >
        <button
          ref={control.buttonRef}
          type="button"
          disabled={!inMonth}
          aria-label={inMonth ? dayAriaLabel(day, dayAppointments.length) : undefined}
          aria-expanded={inMonth ? control.isOpen : undefined}
          aria-haspopup={inMonth ? "dialog" : undefined}
          onClick={control.onClick}
          className="absolute inset-0 rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
        <div className="pointer-events-none relative flex w-full min-w-0 flex-1 flex-col gap-1">
          <div className="flex w-full items-start justify-between gap-1">
            <span className="text-sm font-medium tabular-nums md:text-base">
              {Number(day.slice(8))}
            </span>
            {shown.length > 0 ? (
              <span className="flex shrink-0 items-center gap-0.5 pt-1">
                {shown.map((appointment) => (
                  <span
                    key={appointment.id}
                    className={cn("size-1 shrink-0 rounded-full md:size-1.5", DOT[STATUS_TONE[appointment.status]])}
                  />
                ))}
                {extra > 0 ? (
                  <span className="shrink-0 text-[0.625rem] leading-none text-muted">+{extra}</span>
                ) : null}
              </span>
            ) : null}
          </div>
          {markerSlice.shown.length > 0 ? (
            <ul className="flex w-full min-w-0 flex-col gap-0.5">
              {markerSlice.shown.map((marker) => (
                <li key={marker.id} className="min-w-0">
                  <CalendarMarkerItem marker={marker} compact />
                </li>
              ))}
              {markerSlice.extra > 0 && markerSlice.moreLabel ? (
                <li className="min-w-0">
                  <button
                    type="button"
                    onClick={control.onClick}
                    aria-label={CALENDAR_MARKER_COPY.moreLabel(markerSlice.extra)}
                    className="pointer-events-auto inline-flex min-h-11 w-full items-center rounded-control px-0.5 text-left text-[0.625rem] font-medium leading-tight text-muted hover:bg-raised hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent md:min-h-0 md:py-0.5"
                  >
                    {markerSlice.moreLabel}
                  </button>
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="grid items-start gap-4 xl:grid-cols-3" aria-busy={isLoading || undefined}>
        <div className="order-2 lg:order-1 xl:col-span-2">
          <Card>
            <CardBody flush>
              <div className="p-1.5 md:p-3">
                {monthNav}
                <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted md:gap-x-4">
                  {STATUS_ORDER.map((status) => (
                    <span key={status} className="flex items-center gap-1.5">
                      <span className={cn("size-1.5 rounded-full", DOT[STATUS_TONE[status]])} />
                      {statusLegendLabel(status)}
                    </span>
                  ))}
                </div>
                {loadError ? (
                  <p
                    role="alert"
                    className="mb-3 flex flex-wrap items-center gap-2 text-xs text-danger"
                  >
                    {loadError}
                    {onRetry ? (
                      <Button type="button" size="sm" variant="ghost" onClick={onRetry}>
                        Retry
                      </Button>
                    ) : null}
                  </p>
                ) : null}
                <div className="grid grid-cols-7 gap-1 md:gap-1.5">
                  {WEEKDAY_LABELS.map((label) => (
                    <span key={label} className="pb-1 text-center text-xs text-muted">
                      {label}
                    </span>
                  ))}
                  {isLoading
                    ? weeks.flat().map((day) => {
                        const inMonth = day >= firstDay && day <= lastDay;
                        return (
                          <div
                            key={day}
                            aria-hidden
                            className={cn(
                              "flex min-h-20 w-full flex-col items-start justify-between rounded-control border p-1 md:min-h-24 md:p-2",
                              inMonth
                                ? "border-hairline bg-surface motion-safe:animate-pulse"
                                : "border-transparent",
                            )}
                          >
                            <span
                              className={cn(
                                "text-sm font-medium tabular-nums md:text-base",
                                inMonth ? "text-muted/50" : "text-muted/30",
                              )}
                            >
                              {Number(day.slice(8))}
                            </span>
                          </div>
                        );
                      })
                    : weeks.flat().map((day) => {
                        const inMonth = day >= firstDay && day <= lastDay;
                        if (!inMonth || !isWide) {
                          return (
                            <Fragment key={day}>
                              {renderCell(day, {
                                isOpen: openDay === day,
                                onClick: () => setOpenDay(day),
                              })}
                            </Fragment>
                          );
                        }
                        return (
                          <Popover
                            key={day}
                            label={dayHeading(day)}
                            width="20rem"
                            className="relative block w-full"
                            defaultOpen={day === initialOpenDay}
                            trigger={({ ref, isOpen, toggle }) =>
                              renderCell(day, { isOpen, onClick: toggle, buttonRef: ref })
                            }
                          >
                            <AppointmentDayPanel
                              appointments={byDay.get(day) ?? []}
                              markers={markersByDay.get(day) ?? []}
                              names={names}
                              timeZone={timeZone}
                              weekHref={weekHref}
                              bookingHref={bookingHref}
                              editHref={editHref}
                              onAppointmentSaved={onAppointmentSaved}
                            />
                          </Popover>
                        );
                      })}
                </div>
              </div>
              {!isLoading && !loadError && byDay.size === 0 ? (
                <div className="border-t border-hairline p-5">
                  <EmptyState
                    headingLevel={2}
                    icon={CalendarDays}
                    title="No bookings this month"
                    description="Bookings appear in Calendar, and the system keeps your Google Calendar in step."
                    action={
                      bookingLink ? (
                        <CopyButton value={bookingLink} label="Copy booking link" />
                      ) : undefined
                    }
                  />
                </div>
              ) : null}
            </CardBody>
          </Card>
        </div>

        <Card className="order-1 lg:order-2">
          <CardHeader title="Upcoming bookings" />
          <CardBody flush={!isLoading && upcoming.length > 0}>
            {isLoading ? (
              <div className="p-5">
                <div
                  aria-hidden
                  className="h-24 rounded-control border border-hairline bg-surface motion-safe:animate-pulse"
                />
              </div>
            ) : upcoming.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={CalendarDays}
                  title="No upcoming bookings"
                  description="The next bookings from today appear here, with the time and the status."
                />
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {upcoming.map((appointment) => {
                  const day = appointmentDayKey(appointment);
                  if (!day) return null;
                  return (
                    <li key={appointment.id}>
                      <Link
                        href={`/calendar?view=month&month=${day.slice(0, 7)}&day=${day}`}
                        className="block px-5 py-3 text-sm hover:bg-surface"
                      >
                        <span className="block truncate text-ink">
                          {(appointment.contact_id ? names.get(appointment.contact_id) : null) ?? appointment.title}
                        </span>
                        <span className="mt-0.5 flex items-center justify-between gap-2">
                          <span className="text-xs text-muted">
                            {appointment.starts_at
                              ? formatDateTime(appointment.starts_at, timeZone)
                              : formatDate(`${day}T12:00:00Z`, timeZone)}
                          </span>
                          <Badge tone={STATUS_TONE[appointment.status]}>
                            {statusLabel(appointment.status)}
                          </Badge>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      {openDay && !isWide ? (
        <Modal open onClose={() => setOpenDay(null)} title={dayHeading(openDay)} purpose="info">
          <AppointmentDayPanel
            appointments={byDay.get(openDay) ?? []}
            markers={markersByDay.get(openDay) ?? []}
            names={names}
            timeZone={timeZone}
            weekHref={weekHref}
            bookingHref={bookingHref}
            editHref={editHref}
            onAppointmentSaved={onAppointmentSaved}
          />
        </Modal>
      ) : null}

    </>
  );
}
