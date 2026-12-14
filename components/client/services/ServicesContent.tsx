import { DataTable, type Column } from "@/components/shared/DataTable";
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
  const popular = mostBookedWords(mostBooked);
  const columns: Column<ServiceRow>[] = [
    {
      key: "service",
      header: "Service",
      className: "wrap-anywhere",
      render: (row) => (
        <>
          <p className="font-medium text-ink">{row.name}</p>
          {row.description ? <p className="text-xs text-muted">{row.description}</p> : null}
        </>
      ),
    },
    {
      key: "price",
      header: "Price",
      className: "font-medium tabular-nums text-ink wrap-anywhere",
      render: (row) => priceWords(row.priceCents, currency),
    },
    {
      key: "length",
      header: "Length",
      className: "tabular-nums text-muted",
      render: (row) => lengthWords(row.lengthMinutes),
    },
    {
      key: "bookings",
      header: "Bookings",
      className: "tabular-nums text-muted",
      render: (row) => row.bookingsWords,
    },
    {
      key: "money",
      header: "Money this year",
      className: "tabular-nums text-ink wrap-anywhere",
      render: (row) => row.moneyWords,
    },
    {
      key: "offered",
      header: "Offered",
      render: (row) => (
        <Badge tone={row.active ? "ok" : "neutral"}>
          {row.active ? "Offered" : "No longer offered"}
        </Badge>
      ),
    },
  ];
  if (canWrite) {
    columns.push({
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      render: (row) => <ServiceDialog service={row} currency={currency} />,
    });
  }

  return (
    <Card>
      <CardHeader
        title="Services and prices"
        description={
          rows.length === 0
            ? "What you sell, what it costs and how long it takes."
            : "Bookings and money are this year, in the business's own time zone."
        }
        action={canWrite ? <ServiceDialog currency={currency} /> : null}
      />
      <CardBody className="space-y-3 border-t border-hairline">
        {rows.length > 0 ? (
          <section className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 wrap-anywhere">
            <p className="text-sm font-medium text-ink">{band}</p>
            {popular ? <p className="text-xs text-muted">{popular}</p> : null}
          </section>
        ) : null}
        <DataTable
          rows={rows}
          getRowKey={(row) => row.id}
          columns={columns}
          empty={<p className="text-sm text-muted">{SERVICES_EMPTY.page}</p>}
        />
      </CardBody>
    </Card>
  );
}
