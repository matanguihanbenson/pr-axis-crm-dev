import Link from "next/link";
import { Clock, Package, Trophy } from "lucide-react";
import { DataTable, type Column } from "@/components/shared/DataTable";
import { RowActions } from "@/components/shared/RowActions";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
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
  page,
  bookingsEnabled,
}: {
  rows: ServiceRow[];
  band: string;
  mostBooked: ServiceRow | null;
  currency: string | null;
  canWrite: boolean;
  page: number;
  bookingsEnabled: boolean;
}) {
  const popular = mostBookedWords(mostBooked);
  const detailHref = (row: ServiceRow) => `/services?service=${row.id}${page > 1 ? `&page=${page}` : ""}`;
  const columns: Column<ServiceRow>[] = [
    {
      key: "service",
      header: "Service",
      className: "wrap-anywhere",
      render: (row) => (
        <Link href={detailHref(row)} className="flex min-w-0 items-center gap-3 hover:text-accent">
          <Package aria-hidden className="size-4 shrink-0 text-muted" />
          <section className="min-w-0">
            <p className="font-medium text-ink hover:text-accent">{row.name}</p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
              <Clock className="size-3" aria-hidden />{lengthWords(row.lengthMinutes)}
            </p>
          </section>
        </Link>
      ),
    },
    {
      key: "price",
      header: "Price",
      numeric: true,
      className: "font-medium tabular-nums text-ink wrap-anywhere",
      render: (row) => priceWords(row.priceCents, currency),
    },
    {
      key: "offered",
      header: "Availability",
      render: (row) => (
        <Badge tone={row.active ? "ok" : "neutral"}>
          {row.active ? "Offered" : "No longer offered"}
        </Badge>
      ),
    },
  ];
  if (bookingsEnabled) {
    columns.push(
      { key: "bookings", header: "Bookings this year", numeric: true, render: (row) => row.bookings },
      { key: "money", header: "Value at current price", numeric: true, render: (row) => row.moneyCents ? row.moneyWords : "0" },
    );
  }
  return (
    <Card>
      <CardHeader
        title="Service catalog"
        icon={<Package className="size-4" aria-hidden />}
        description={rows.length ? band : undefined}
        action={popular && <p className="flex items-center gap-2 text-xs wrap-anywhere text-muted">
          <Trophy aria-hidden className="size-4 shrink-0 text-accent" />{popular}
        </p>}
      />
      <CardBody flush className="border-t border-hairline">
        <DataTable
          embedded
          rows={rows}
          getRowKey={(row) => row.id}
          rowHref={detailHref}
          actions={(row) => (
            <RowActions
              name={row.name}
              items={[
                { label: "Open service", icon: "view", href: detailHref(row) },
                canWrite && {
                  label: "Edit service",
                  icon: "edit",
                  control: <ServiceDialog service={row} currency={currency} iconOnly />,
                },
              ]}
            />
          )}
          columns={columns}
          empty={
            <EmptyState
              icon={Package}
              title={canWrite && bookingsEnabled ? SERVICES_EMPTY.page : "No service is set up yet."}
              action={canWrite ? <ServiceDialog currency={currency} /> : undefined}
            />
          }
        />
      </CardBody>
    </Card>
  );
}
