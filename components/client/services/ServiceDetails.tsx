import Link from "next/link";
import { BarChart3, Calculator, CalendarDays, Clock, ExternalLink, Package, Tag } from "lucide-react";
import { ComparisonBars } from "@/components/shared/ComparisonBars";
import { EmptyState } from "@/components/shared/EmptyState";
import { FactList } from "@/components/shared/FactList";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { appointmentWhen, STATUS_ORDER, STATUS_TONE, statusLegendLabel } from "@/features/appointment/schedule";
import type { ServiceDetail } from "@/lib/db/services";
import { lengthWords, priceWords, type ServiceRow } from "@/lib/services-words";
import { formatDate } from "@/lib/utils/format";

export function ServiceDetails({ service, detail, currency, timeZone, bookingLinks }: {
  service: ServiceRow;
  detail: ServiceDetail | null;
  currency: string | null;
  timeZone: string;
  bookingLinks: boolean;
}) {
  return (
    <article className="space-y-4 wrap-anywhere">
      <header className="flex flex-wrap items-center gap-2">
        <Package className="size-5 text-muted" aria-hidden />
        <h1 className="text-lg font-semibold text-ink">{service.name}</h1>
        <Badge tone={service.active ? "ok" : "neutral"}>{service.active ? "Offered" : "No longer offered"}</Badge>
      </header>
      <Card>
        <dl className={`grid grid-cols-2 gap-4 px-4 py-3 ${detail ? "lg:grid-cols-4" : ""}`}>
          <Stat icon={<Tag className="size-4" aria-hidden />} label="Current price" value={priceWords(service.priceCents, currency)} />
          <Stat icon={<Clock className="size-4" aria-hidden />} label="Duration" value={lengthWords(service.lengthMinutes)} />
          {detail && (
            <>
              <Stat icon={<CalendarDays className="size-4" aria-hidden />} label="Bookings this year" value={service.bookings} />
              <Stat
                icon={<Calculator className="size-4" aria-hidden />}
                label="Value at current price"
                info={<InfoPopover title="Booking value" body="This year's bookings, including cancellations, multiplied by the current price. Payments and historical prices are not tracked here." />}
                value={service.moneyCents === 0 ? "0" : service.moneyWords}
              />
            </>
          )}
        </dl>
      </Card>
      <section className={`grid items-start gap-4 ${detail ? "lg:grid-cols-2" : ""}`}>
        <Card>
          <CardHeader title="Service details" icon={<Package className="size-4" aria-hidden />} />
          <CardBody className="border-t border-hairline">
            <FactList rows={[
              ["Description", <p className="max-w-prose whitespace-pre-line">{service.description || "No description added."}</p>],
              ["Added", formatDate(service.createdAt, timeZone)],
              ["Last updated", formatDate(service.updatedAt, timeZone)],
            ]} />
          </CardBody>
        </Card>
        {detail && (
          <Card>
            <CardHeader title="Booking status this year" icon={<BarChart3 className="size-4" aria-hidden />} />
            <CardBody className="border-t border-hairline">
              {service.bookings ? (
                <ComparisonBars label="Booking status this year" rows={STATUS_ORDER.map((status) => ({
                  key: status, label: statusLegendLabel(status), count: detail.statuses[status],
                }))} />
              ) : (
                <EmptyState
                  compact
                  icon={BarChart3}
                  title="No bookings for this service this year."
                />
              )}
            </CardBody>
          </Card>
        )}
      </section>
      {detail && detail.recent.length > 0 && (
        <Card>
          <CardHeader title="Recently added bookings" description="The latest five added for this year." icon={<CalendarDays className="size-4" aria-hidden />} />
          <ul className="divide-y divide-hairline border-t border-hairline">
            {detail.recent.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <section className="min-w-0">
                  {bookingLinks ? (
                    <Link href={`/booking/details/${row.id}`} className="inline-flex items-center gap-2 font-medium text-accent hover:underline">
                      {row.title}<ExternalLink className="size-3.5 shrink-0" aria-hidden />
                    </Link>
                  ) : <p className="font-medium text-ink">{row.title}</p>}
                  <p className="text-xs text-muted">{appointmentWhen(row, timeZone)}</p>
                </section>
                <Badge tone={STATUS_TONE[row.status]}>{statusLegendLabel(row.status)}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </article>
  );
}
