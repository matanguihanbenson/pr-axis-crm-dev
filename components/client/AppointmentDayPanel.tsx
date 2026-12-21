import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/Button";
import { sortByStart } from "@/features/appointment/schedule";
import type { Appointment } from "@/lib/db/types";
import { AppointmentRow } from "./AppointmentRow";

/** One day's schedule: the same rows and actions the week grid uses. */
export function AppointmentDayPanel({
  appointments,
  names,
  timeZone,
  weekHref,
  bookingHref,
  editHref,
  onAppointmentSaved,
}: {
  appointments: Appointment[];
  names: Map<string, string>;
  timeZone?: string;
  weekHref: string;
  /** The booking page for this business, or null when it has none. */
  bookingHref: string | null;
  /** The calendar form for one visit, or undefined where nothing may write. */
  editHref?: (id: string) => string;
  onAppointmentSaved?: (appointment: Appointment) => void;
}) {
  const ordered = sortByStart(appointments);

  return (
    <div className="space-y-2">
      {ordered.length === 0 ? (
        <EmptyState
          compact
          icon={CalendarDays}
          title="No bookings on this day."
          action={
            bookingHref ? (
              <Button size="sm" variant="secondary" href={bookingHref}>
                Book a customer
              </Button>
            ) : undefined
          }
        />
      ) : (
        ordered.map((appointment) => (
          <AppointmentRow
            key={appointment.id}
            appointment={appointment}
            name={(appointment.contact_id ? names.get(appointment.contact_id) : null) ?? appointment.title}
            timeZone={timeZone}
            editHref={editHref?.(appointment.id)}
            onSaved={onAppointmentSaved}
          />
        ))
      )}
      <Link href={weekHref} className="inline-block pt-1 text-xs text-accent hover:underline">
        See this week
      </Link>
    </div>
  );
}
