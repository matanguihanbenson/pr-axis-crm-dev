import { CalendarDays, ChevronRight, MapPin } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { Badge } from "@/components/ui/Badge";
import { BookingFilters } from "./BookingFilters";
import type { BookingFilters as FilterValues } from "@/lib/booking-filters";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { BookingRow } from "@/lib/db/appointments";
import { STATUS_TONE, statusLabel } from "@/features/appointment/schedule";
import { appointmentWhen } from "@/features/appointment/schedule";

export function BookingAppointments({
  appointments,
  timeZone,
  total,
  page,
  pages,
  pageSize,
  pageHref,
  filters,
}: {
  appointments: BookingRow[];
  timeZone?: string;
  total: number;
  page: number;
  pages: number;
  pageSize: number;
  pageHref: (page: number) => string;
  filters: FilterValues;
}) {
  const filterCount = Object.values(filters).filter(Boolean).length;
  const filtered = filterCount > 0;
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  return (
    <Card>
      <header className="@container border-b border-hairline pb-3">
        <CardHeader
          title="Bookings"
          info={<p className="ml-1 text-xs text-muted">{total} {total === 1 ? "appointment" : "appointments"}</p>}
          className="py-3"
          action={filtered && (
            <Link href="/booking" className="text-xs text-accent">Clear filters ({filterCount})</Link>
          )}
        />
        <BookingFilters values={filters} />
      </header>
      <CardBody flush>
        {appointments.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={CalendarDays}
              title={filtered?"No matching bookings":"No bookings yet"}
              description={filtered?"Adjust the filters to see more bookings.":"When a customer books from your public page, the appointment appears here."}
            />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-hairline">
              {appointments.map((appointment) => (
                <li key={appointment.id}>
                  <Link
                    href={pageHref(page).replace("/booking",`/booking/details/${appointment.id}`)}
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 hover:bg-raised focus-visible:bg-raised sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto] sm:px-5"
                  >
                    <CalendarDays
                      className="size-9 rounded-control border border-hairline bg-raised p-2 text-accent"
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm text-ink">
                        {appointment.contact.name || appointment.title}
                      </p>
                      <p className="text-xs text-muted">
                        {appointmentWhen(appointment, timeZone)}
                      </p>
                    </div>
                    <p className="hidden items-center gap-2 text-sm text-muted sm:flex">
                      <MapPin className="size-4" />
                      {appointment.meeting_method?.label ?? "Method not set"}
                    </p>
                    <div className="flex shrink-0 items-center gap-2">
                      {appointment.is_test ? (
                        <Badge tone="warn">Test</Badge>
                      ) : null}
                      <Badge tone={STATUS_TONE[appointment.status]}>
                        {statusLabel(appointment.status)}
                      </Badge>
                      <ChevronRight className="size-4 text-muted" aria-hidden />
                    </div>
                  </Link>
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
