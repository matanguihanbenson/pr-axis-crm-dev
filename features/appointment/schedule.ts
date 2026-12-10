import type { Appointment, AppointmentStatus } from "@/lib/db/types";
import { formatDate, formatDateTime } from "@/lib/utils/format";

export function appointmentWhen(appointment: Pick<Appointment,"starts_at"|"booking_date">, timeZone?:string) {
  if (appointment.starts_at) return formatDateTime(appointment.starts_at,timeZone);
  return appointment.booking_date ? formatDate(appointment.booking_date,"UTC") : "Not scheduled";
}

export type AppointmentStatusTone = "neutral" | "ok" | "warn" | "danger";

export const STATUS_TONE: Record<AppointmentStatus, AppointmentStatusTone> = {
  booked: "neutral",
  confirmed: "ok",
  completed: "ok",
  no_show: "danger",
  cancelled: "warn",
};

export const STATUS_ORDER: AppointmentStatus[] = [
  "booked",
  "confirmed",
  "completed",
  "no_show",
  "cancelled",
];

export function statusLabel(status: AppointmentStatus): string {
  return status.replace("_", " ");
}

/** The legend spells a status as a word, so it starts with a capital. */
export function statusLegendLabel(status: AppointmentStatus): string {
  const label = statusLabel(status);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** The day a booking sits on: its start when it has a time, its date otherwise. */
export function appointmentDayKey(appointment: Appointment): string | null {
  const on = appointment.starts_at ?? appointment.booking_date;
  return on ? on.slice(0, 10) : null;
}

function startValue(appointment: Appointment): string {
  return appointment.starts_at ?? `${appointment.booking_date ?? ""}T00:00:00.000Z`;
}

export function sortByStart(appointments: Appointment[]): Appointment[] {
  return appointments.toSorted((left, right) =>
    startValue(left).localeCompare(startValue(right)),
  );
}

/** The next few bookings from a day onward, in time order. */
export function upcomingAppointments(
  appointments: Appointment[],
  fromDay: string,
  limit = 5,
): Appointment[] {
  return sortByStart(appointments)
    .filter((appointment) => {
      const day = appointmentDayKey(appointment);
      return day !== null && day >= fromDay;
    })
    .slice(0, limit);
}
