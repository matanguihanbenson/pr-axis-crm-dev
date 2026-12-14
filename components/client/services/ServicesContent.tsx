import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ServiceDialog } from "./ServiceDialog";
import {
  SERVICES_EMPTY,
  lengthWords,
  mostBookedWords,
  priceWords,
  type ServiceRow,
} from "@/lib/services-words";

/**
 * The services page body: one sentence with the size of the catalog, then one
 * plain table. A service that is no longer offered stays in the table, marked,
 * because its past bookings still belong to it.
 */
export function ServicesContent({
  rows,
  band,
  mostBooked,
  currency,
  canWrite,
}: {
  rows: ServiceRow[];
  band: string;
  mostBooked: ServiceRow | null;
  currency: string | null;
  canWrite: boolean;
}) {
  if (rows.length === 0) {
    return (
      <Card>
        <CardHeader
          title="Services and prices"
          description="What you sell, what it costs and how long it takes."
          action={canWrite ? <ServiceDialog currency={currency} /> : null}
        />
        <CardBody className="border-t border-hairline">
          <p className="text-sm text-muted">{SERVICES_EMPTY.page}</p>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="space-y-1">
          <p className="text-base font-semibold text-ink">{band}</p>
          {mostBookedWords(mostBooked) ? (
            <p className="text-sm text-muted">{mostBookedWords(mostBooked)}</p>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Services and prices"
          description="Bookings and money are this year, in the business's own time zone."
          action={canWrite ? <ServiceDialog currency={currency} /> : null}
        />
        <CardBody className="border-t border-hairline">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b border-hairline text-left text-xs text-muted">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Service
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Price
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Length
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Bookings
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Money this year
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Offered
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3">
                      <span className="block break-words font-medium text-ink">{row.name}</span>
                      {row.description ? (
                        <span className="block text-xs text-muted">{row.description}</span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 text-ink">{priceWords(row.priceCents, currency)}</td>
                    <td className="py-2.5 pr-3 text-muted">{lengthWords(row.lengthMinutes)}</td>
                    <td className="py-2.5 pr-3 text-muted">{row.bookingsWords}</td>
                    <td className="py-2.5 pr-3 text-muted">{row.moneyWords}</td>
                    <td className="py-2.5 pr-3">
                      <Badge tone={row.active ? "ok" : "neutral"}>
                        {row.active ? "Offered" : "No longer offered"}
                      </Badge>
                    </td>
                    <td className="py-2.5 text-right">
                      {canWrite ? <ServiceDialog service={row} currency={currency} /> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
