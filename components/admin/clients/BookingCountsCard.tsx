import { Card, CardBody } from "@/components/ui/Card";
import type { TenantWeekVisits } from "@/lib/db/admin-bookings";

const LABEL = {
  booked: "Booked",
  confirmed: "Confirmed",
  completed: "Completed",
  no_show: "No-show",
  cancelled: "Cancelled",
} as const;

/**
 * D-312. A client's appointment titles name the customer, so the staff face
 * gets the week's counts. Completed visits are kept because billing a visit
 * needs that figure.
 */
export function BookingCountsCard({ visits }: { visits: TenantWeekVisits }) {
  return (
    <Card>
      <CardBody className="space-y-3">
        <p className="text-sm text-ink">
          This week: {visits.total} visits, {visits.byStatus.confirmed} confirmed,{" "}
          {visits.byStatus.no_show} no-show, {visits.byStatus.cancelled} cancelled.
        </p>
        <p className="text-xs text-muted">
          Completed visits, used to answer a billing question: {visits.byStatus.completed}.
        </p>
        <p className="text-xs text-muted">
          The appointment titles and the customer are not shown.
        </p>
      </CardBody>
    </Card>
  );
}
