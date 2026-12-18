"use client";

import { CalendarDays } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { appointmentDayKey } from "@/features/appointment/schedule";
import type { Appointment } from "@/lib/db/types";
import { AppointmentRow } from "./AppointmentRow";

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
          const dayAppointments = appointments.filter(
            (appointment) => appointmentDayKey(appointment) === key,
          );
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
                  <EmptyState compact icon={CalendarDays} title="Free." />
                ) : (
                  dayAppointments.map((appointment) => (
                    <AppointmentRow
                      key={appointment.id}
                      appointment={appointment}
                      name={(appointment.contact_id ? names.get(appointment.contact_id) : null) ?? appointment.title}
                      timeZone={timeZone}
                      readOnly={readOnly}
                    />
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
