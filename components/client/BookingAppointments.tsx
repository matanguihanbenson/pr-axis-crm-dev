import { CalendarDays, ChevronRight, MapPin } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { Badge } from "@/components/ui/Badge";
import { BookingFilters } from "./BookingFilters";
import type { BookingFilters as FilterValues } from "@/lib/booking-filters";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { BookingRow } from "@/lib/db/appointments";
import { appointmentWhen, STATUS_TONE, statusLabel } from "@/features/appointment/schedule";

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
    <Card className="@container">
      <CardBody flush className="border-b border-hairline pb-3">
        <CardHeader
          title="Bookings"
          icon={<CalendarDays className="size-4" aria-hidden />}
          info={<p className="text-xs tabular-nums text-muted">{total} {total === 1 ? "appointment" : "appointments"}</p>}
          className="pt-2 pb-2"
          action={filtered && (
            <Link href="/booking" className="inline-flex min-h-9 items-center text-xs text-accent hover:underline">Clear filters ({filterCount})</Link>
          )}
        />
        <BookingFilters values={filters} />
      </CardBody>
      <CardBody flush>
        {appointments.length === 0 ? (
          <CardBody>
            <EmptyState
              icon={CalendarDays}
              title={filtered?"No matching bookings":"No bookings yet"}
              description={filtered?"Adjust the filters to see more bookings.":"When a customer books from your public page, the appointment appears here."}
            />
          </CardBody>
        ) : (
          <>
            <ul className="divide-y divide-hairline">
              {appointments.map((appointment) => (
                <li key={appointment.id}>
                  <Link
                    href={pageHref(page).replace("/booking",`/booking/details/${appointment.id}`)}
                    className="flex items-center gap-2 px-4 py-3 hover:bg-raised focus-visible:bg-raised"
                  >
                    <section className="grid min-w-0 flex-1 grid-cols-1 items-center gap-x-4 gap-y-1 @2xl:grid-cols-3">
                      <header className="min-w-0">
                        <p className="wrap-anywhere text-sm font-semibold text-ink">
                          {appointment.contact.name || appointment.title}
                        </p>
                        <p className="text-xs tabular-nums text-muted">
                          {appointmentWhen(appointment, timeZone)}
                        </p>
                      </header>
                      <p className="flex items-center gap-1.5 text-xs wrap-anywhere text-muted @2xl:text-sm">
                        <MapPin className="size-4 shrink-0" aria-hidden />
                        {appointment.meeting_method?.label ?? "Method not set"}
                      </p>
                      <p className="flex flex-wrap items-center gap-1.5 @2xl:justify-end">
                        {appointment.is_test ? (
                          <Badge tone="warn">Test</Badge>
                        ) : null}
                        <Badge tone={STATUS_TONE[appointment.status]}>
                          {statusLabel(appointment.status)}
                        </Badge>
                      </p>
                    </section>
                    <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline px-4 py-3 text-xs tabular-nums text-muted">
              <p>
                Showing {first}–{last} of {total}
              </p>
              <Pagination page={page} pages={pages} href={pageHref} />
            </footer>
          </>
        )}
      </CardBody>
    </Card>
  );
}
