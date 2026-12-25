import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/Button";
import { sortByStart } from "@/features/appointment/schedule";
import { CALENDAR_MARKER_COPY, type CalendarMarker } from "@/lib/calendar-markers";
import type { Appointment } from "@/lib/db/types";
import { AppointmentRow } from "./AppointmentRow";
import { CalendarMarkerItem } from "./calendar/CalendarMarkerItem";

/** One day's schedule: the same rows and actions the week grid uses. */
export function AppointmentDayPanel({
  appointments,
  markers = [],
  names,
  timeZone,
  weekHref,
  bookingHref,
  editHref,
  onAppointmentSaved,
}: {
  appointments: Appointment[];
  markers?: CalendarMarker[];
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
      {markers.length > 0 ? (
        <section
          aria-label={CALENDAR_MARKER_COPY.dayListTitle}
          className="space-y-2 border-t border-hairline pt-3"
        >
          <h3 className="text-xs font-semibold text-muted">{CALENDAR_MARKER_COPY.dayListTitle}</h3>
          <ul className="space-y-1.5">
            {markers.map((marker) => (
              <li key={marker.id}>
                <CalendarMarkerItem marker={marker} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <Link href={weekHref} className="inline-block pt-1 text-xs text-accent hover:underline">
        See this week
      </Link>
    </div>
  );
}
