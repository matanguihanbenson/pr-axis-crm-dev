"use client";

import { Fragment, useEffect, useState, type Ref } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { CopyButton } from "@/components/shared/CopyButton";
import { EmptyState } from "@/components/shared/EmptyState";
import { Modal } from "@/components/shared/Modal";
import { Popover } from "@/components/shared/Popover";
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
    const query = window.matchMedia("(min-width: 768px)");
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
  appointments,
  upcoming,
  names,
  timeZone,
  initialOpenDay,
  bookingHref,
  bookingLink,
  weekHref,
}: {
  month: string;
  appointments: Appointment[];
  /** The next few bookings from today, filled by the page. */
  upcoming: Appointment[];
  names: Map<string, string>;
  timeZone?: string;
  initialOpenDay?: string;
  bookingHref: string | null;
  /** The tenant's booking link, when one is configured. */
  bookingLink: string | null;
  weekHref: string;
}) {
  const { weeks, firstDay, lastDay } = monthRange(month);
  const [openDay, setOpenDay] = useState<string | null>(initialOpenDay ?? null);
  const isWide = useIsWide();
  const today = todayKey();

  const byDay = new Map<string, Appointment[]>();
  for (const appointment of appointments) {
    const key = appointmentDayKey(appointment);
    if (!key || key < firstDay || key > lastDay) continue;
    const day = byDay.get(key);
    if (day) day.push(appointment);
    else byDay.set(key, [appointment]);
  }

  function renderCell(
    day: string,
    control: { isOpen: boolean; onClick: () => void; buttonRef?: Ref<HTMLButtonElement> },
  ) {
    const inMonth = day >= firstDay && day <= lastDay;
    const dayAppointments = inMonth ? (byDay.get(day) ?? []) : [];
    const shown = dayAppointments.slice(0, MAX_DOTS);
    const extra = dayAppointments.length - shown.length;
    const isToday = day === today;

    return (
      <button
        ref={control.buttonRef}
        type="button"
        disabled={!inMonth}
        aria-label={inMonth ? dayAriaLabel(day, dayAppointments.length) : undefined}
        aria-expanded={inMonth ? control.isOpen : undefined}
        aria-haspopup={inMonth ? "dialog" : undefined}
        onClick={control.onClick}
        className={cn(
          "flex min-h-16 w-full flex-col items-start gap-1 rounded-control border p-1.5 text-left md:min-h-20 md:p-2",
          inMonth ? "border-hairline text-ink" : "cursor-default border-transparent text-muted/50",
          inMonth && !isToday && "hover:bg-surface",
          inMonth && day < today && !isToday && "text-muted",
          isToday && "border-accent",
        )}
      >
        <span className="text-xs tabular-nums">{Number(day.slice(8))}</span>
        {shown.length > 0 ? (
          <span className="flex flex-wrap items-center gap-0.5">
            {shown.map((appointment) => (
              <span
                key={appointment.id}
                className={cn("size-1.5 rounded-full", DOT[STATUS_TONE[appointment.status]])}
              />
            ))}
            {extra > 0 ? (
              <span className="text-[10px] leading-none text-muted">+{extra}</span>
            ) : null}
          </span>
        ) : null}
      </button>
    );
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
        {STATUS_ORDER.map((status) => (
          <span key={status} className="flex items-center gap-1.5">
            <span className={cn("size-1.5 rounded-full", DOT[STATUS_TONE[status]])} />
            {statusLegendLabel(status)}
          </span>
        ))}
      </div>

      <Card>
        <CardBody className="p-2 md:p-3">
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_LABELS.map((label) => (
              <span key={label} className="pb-1 text-center text-[11px] text-muted">
                {label}
              </span>
            ))}
            {weeks.flat().map((day) => {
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
                  width={320}
                  className="relative block w-full"
                  defaultOpen={day === initialOpenDay}
                  trigger={({ ref, isOpen, toggle }) =>
                    renderCell(day, { isOpen, onClick: toggle, buttonRef: ref })
                  }
                >
                  <AppointmentDayPanel
                    appointments={byDay.get(day) ?? []}
                    names={names}
                    timeZone={timeZone}
                    weekHref={weekHref}
                    bookingHref={bookingHref}
                  />
                </Popover>
              );
            })}
          </div>
        </CardBody>
      </Card>

      {openDay && !isWide ? (
        <Modal open onClose={() => setOpenDay(null)} title={dayHeading(openDay)} purpose="info">
          <AppointmentDayPanel
            appointments={byDay.get(openDay) ?? []}
            names={names}
            timeZone={timeZone}
            weekHref={weekHref}
            bookingHref={bookingHref}
          />
        </Modal>
      ) : null}

      <Card className="mt-4">
        <CardHeader title="Upcoming bookings" />
        <CardBody flush={upcoming.length > 0}>
          {upcoming.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted">No upcoming bookings.</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {upcoming.map((appointment) => {
                const day = appointmentDayKey(appointment);
                if (!day) return null;
                return (
                  <li key={appointment.id}>
                    <Link
                      href={`/calendar?view=month&month=${day.slice(0, 7)}&day=${day}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm hover:bg-surface"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-ink">
                          {names.get(appointment.contact_id) ?? appointment.title}
                        </span>
                        <span className="block text-xs text-muted">
                          {appointment.starts_at
                            ? formatDateTime(appointment.starts_at, timeZone)
                            : formatDate(`${day}T12:00:00Z`, timeZone)}
                        </span>
                      </span>
                      <Badge tone={STATUS_TONE[appointment.status]}>
                        {statusLabel(appointment.status)}
                      </Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      {byDay.size === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={CalendarDays}
            title="No bookings this month"
            description="Share your booking page and bookings will appear here, with a confirmation and reminders sent for you."
            action={
              bookingLink ? <CopyButton value={bookingLink} label="Copy booking link" /> : undefined
            }
          />
        </div>
      ) : null}
    </>
  );
}
