import Link from "next/link";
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
}: {
  appointments: Appointment[];
  names: Map<string, string>;
  timeZone?: string;
  weekHref: string;
  /** The booking page for this business, or null when it has none. */
  bookingHref: string | null;
}) {
  const ordered = sortByStart(appointments);

  return (
    <div className="space-y-2">
      {ordered.length === 0 ? (
        <div className="space-y-2">
          <p className="text-xs text-muted">No bookings on this day.</p>
          {bookingHref ? (
            <Button size="sm" variant="secondary" href={bookingHref}>
              Book a customer
            </Button>
          ) : null}
        </div>
      ) : (
        ordered.map((appointment) => (
          <AppointmentRow
            key={appointment.id}
            appointment={appointment}
            name={names.get(appointment.contact_id) ?? appointment.title}
            timeZone={timeZone}
          />
        ))
      )}
      <Link href={weekHref} className="inline-block pt-1 text-xs text-accent hover:underline">
        See this week
      </Link>
    </div>
  );
}
