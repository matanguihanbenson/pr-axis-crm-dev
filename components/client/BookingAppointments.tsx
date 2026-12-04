import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { Appointment } from "@/lib/db/types";
import { formatDate, formatDateTime } from "@/lib/utils/format";

const STATUS_TONE = {
  booked: "neutral",
  confirmed: "ok",
  cancelled: "warn",
  completed: "ok",
  no_show: "warn",
} as const;

function whenLabel(appointment: Appointment, timeZone?: string): string {
  if (appointment.starts_at) return formatDateTime(appointment.starts_at, timeZone);
  if (appointment.booking_date) {
    return formatDate(`${appointment.booking_date}T12:00:00Z`, timeZone);
  }
  return "None yet";
}

export function BookingAppointments({
  appointments,
  names,
  timeZone,
  total,
  page,
  pages,
  pageSize,
  pageHref,
}: {
  appointments: Appointment[];
  names: Map<string, string>;
  timeZone?: string;
  total: number;
  page: number;
  pages: number;
  pageSize: number;
  pageHref: (page: number) => string;
}) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  return (
    <Card>
      <CardHeader
        title="Bookings"
        description="Booked, confirmed and cancelled appointments."
      />
      <CardBody flush>
        {appointments.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={CalendarDays}
              title="No bookings yet"
              description="When a customer books from your public page, the appointment appears here."
            />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-hairline">
              {appointments.map((appointment) => (
                <li
                  key={appointment.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">
                      {names.get(appointment.contact_id) ?? appointment.title}
                    </p>
                    <p className="text-xs text-muted">{whenLabel(appointment, timeZone)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {appointment.is_test ? <Badge tone="warn">Test</Badge> : null}
                    <Badge tone={STATUS_TONE[appointment.status]}>
                      {appointment.status.replace("_", " ")}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline px-5 py-3 text-xs text-muted">
              <p>
                Showing {first}–{last} of {total}
              </p>
              <Pagination page={page} pages={pages} href={pageHref} />
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
