import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { Badge } from "@/components/ui/Badge";
import {
  appointmentWhen,
  statusLabel,
  STATUS_TONE,
} from "@/features/appointment/schedule";
import type { BookingRow } from "@/lib/db/appointments";

export function ContactBookings({
  rows,
  timeZone,
}: {
  rows: BookingRow[];
  timeZone: string;
}) {
  return (
    <Card>
      <CardHeader title="Bookings" />
      <CardBody flush className="border-t border-hairline">
        {rows.length ? (
          <ul className="divide-y divide-hairline">
            {rows.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/booking/details/${row.id}`}
                  className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-raised"
                >
                  <CalendarDays aria-hidden className="size-4 text-accent" />
                  <p className="min-w-0 flex-1 text-sm font-medium">
                    {row.title}
                    <small className="block text-xs text-muted">
                      {appointmentWhen(row, timeZone)}
                    </small>
                  </p>
                  {row.is_test && <Badge tone="warn">Test</Badge>}
                  <Badge tone={STATUS_TONE[row.status]}>
                    {statusLabel(row.status)}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={CalendarDays}
            title="No bookings yet"
            description="Appointments for this contact appear here."
          />
        )}
      </CardBody>
    </Card>
  );
}
