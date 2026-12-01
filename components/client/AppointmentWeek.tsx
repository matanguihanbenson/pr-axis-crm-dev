"use client";

import { useTransition } from "react";
import { CalendarDays } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { useToast } from "@/components/shared/useToast";
import { setAppointmentStatusAction } from "@/app/(client)/calendar/actions";
import type { Appointment } from "@/lib/db/types";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { toastFailed } from "@/lib/toast";

const STATUS_TONE = {
  booked: "neutral",
  confirmed: "ok",
  completed: "ok",
  no_show: "danger",
  cancelled: "warn",
} as const;

/** The seven-day booking grid. Read-only in preview mode, where nothing may write. */
export function AppointmentWeek({
  weekStart,
  appointments,
  names,
  timeZone,
  readOnly = false,
}: {
  weekStart: Date;
  appointments: Appointment[];
  names: Map<string, string>;
  timeZone?: string;
  readOnly?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function setStatus(appointment: Appointment, status: "completed" | "no_show") {
    const name = names.get(appointment.contact_id) ?? appointment.title;
    const when = appointment.starts_at
      ? formatDateTime(appointment.starts_at, timeZone)
      : formatDate(`${appointment.booking_date}T12:00:00Z`, timeZone);

    startTransition(async () => {
      const result = await setAppointmentStatusAction({ appointmentId: appointment.id, status });
      if (result.error) {
        toast.show(toastFailed("update the appointment", result.error));
        return;
      }
      toast.success(
        status === "completed" ? "Appointment completed" : "Appointment marked no show",
        `${name} on ${when}.`,
      );
    });
  }

  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(weekStart);
    day.setDate(day.getDate() + index);
    return day;
  });

  return (
    <>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {days.map((day) => {
          const key = day.toISOString().slice(0, 10);
          const dayAppointments = appointments.filter((appointment) => {
            const on = appointment.starts_at ?? appointment.booking_date;
            return on ? on.slice(0, 10) === key : false;
          });
          return (
            <Card key={key}>
              <CardHeader
                title={new Intl.DateTimeFormat("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  timeZone,
                }).format(day)}
                description={`${dayAppointments.length} booking${dayAppointments.length === 1 ? "" : "s"}`}
              />
              <CardBody className="space-y-2 pt-3">
                {dayAppointments.length === 0 ? (
                  <p className="text-xs text-muted">Free.</p>
                ) : (
                  dayAppointments.map((appointment) => (
                    <div
                      key={appointment.id}
                      className="rounded-control border border-hairline p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm text-ink">
                            {names.get(appointment.contact_id) ?? appointment.title}
                          </p>
                          {appointment.starts_at ? (
                            <p className="text-[11px] text-muted">
                              {formatDateTime(appointment.starts_at, timeZone)}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-1">
                          {appointment.is_test ? <Badge tone="warn">Test</Badge> : null}
                          <Badge tone={STATUS_TONE[appointment.status]}>
                            {appointment.status.replace("_", " ")}
                          </Badge>
                        </div>
                      </div>
                      {!readOnly &&
                      (appointment.status === "booked" || appointment.status === "confirmed") ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={pending}
                            onClick={() => setStatus(appointment, "completed")}
                          >
                            Mark done
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={pending}
                            onClick={() => setStatus(appointment, "no_show")}
                          >
                            No show
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>

      {appointments.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={CalendarDays}
            title="No bookings this week"
            description="Share your booking page and bookings will appear here, with a confirmation and reminders sent for you."
          />
        </div>
      ) : null}
    </>
  );
}
