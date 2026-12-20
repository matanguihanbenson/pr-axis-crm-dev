import Link from "next/link";
import { Clock, Package, TrendingUp, Trophy } from "lucide-react";
import { DataTable, type Column } from "@/components/shared/DataTable";
import { RowActions } from "@/components/shared/RowActions";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { Badge } from "@/components/ui/Badge";
import { ServiceDialog } from "./ServiceDialog";
import { ServicesToolbar } from "./ServicesToolbar";
import {
  SERVICES_EMPTY,
  lengthWords,
  mostBookedWords,
  priceWords,
  servicesEmptyLine,
  type ServiceRow,
} from "@/lib/services-words";

export function ServicesContent({
  rows,
  band,
  mostBooked,
  bestEarningLine,
  currency,
  canWrite,
  page,
  bookingsEnabled,
  total,
  allTotal,
  query,
  availability,
}: {
  rows: ServiceRow[];
  band: string;
  mostBooked: ServiceRow | null;
  bestEarningLine: string;
  currency: string | null;
  canWrite: boolean;
  page: number;
  bookingsEnabled: boolean;
  total: number;
  allTotal: number;
  query: string;
  availability: string;
}) {
  const popular = mostBookedWords(mostBooked);
  const detailHref = (row: ServiceRow) => {
    const params = new URLSearchParams({ service: row.id });
    if (query) params.set("q", query);
    if (availability) params.set("availability", availability);
    if (page > 1) params.set("page", String(page));
    return `/services?${params.toString()}`;
  };
  const emptyLine = servicesEmptyLine({ total: allTotal, query, availability });
  const columns: Column<ServiceRow>[] = [
    {
      key: "service",
      header: "Service",
      className: "wrap-anywhere",
      render: (row) => (
        <Link
          href={detailHref(row)}
          className="flex min-h-11 min-w-0 items-center gap-3 hover:text-accent"
        >
          <Package aria-hidden className="size-4 shrink-0 text-muted" />
          <section className="min-w-0">
            <p className="font-medium wrap-anywhere text-ink hover:text-accent">{row.name}</p>
            {row.lengthMinutes > 0 ? (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                <Clock className="size-3" aria-hidden />{lengthWords(row.lengthMinutes)}
              </p>
            ) : null}
            <p className="mt-0.5 text-xs tabular-nums text-muted wrap-anywhere">{row.invoiceWords}</p>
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
      { key: "monthCompleted", header: "Completed this month", numeric: true, render: (row) => row.monthCompleted },
      { key: "bookings", header: "Bookings this year", numeric: true, render: (row) => row.bookings },
      { key: "money", header: "Booking value", numeric: true, render: (row) => row.moneyCents ? row.moneyWords : "0" },
    );
  }
  return (
    <Card>
      <CardHeader
        title="Service catalog"
        icon={<Package className="size-4" aria-hidden />}
        description={band || undefined}
        action={
          popular || bestEarningLine ? (
            <div className="flex min-w-0 flex-col gap-1 text-xs wrap-anywhere text-muted sm:items-end">
              {popular ? (
                <p className="flex items-center gap-2">
                  <Trophy aria-hidden className="size-4 shrink-0 text-accent" />{popular}
                </p>
              ) : null}
              {bestEarningLine ? (
                <p className="flex items-center gap-2">
                  {bestEarningLine !== SERVICES_EMPTY.noBilled ? (
                    <TrendingUp aria-hidden className="size-4 shrink-0 text-accent" />
                  ) : null}
                  {bestEarningLine}
                </p>
              ) : null}
            </div>
          ) : null
        }
      />
      <CardBody flush className="border-t border-hairline">
        <ServicesToolbar
          query={query}
          availability={availability}
          total={total}
          allTotal={allTotal}
        />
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
            allTotal === 0 ? (
              <EmptyState
                icon={Package}
                title={canWrite && bookingsEnabled ? SERVICES_EMPTY.page : "No service is set up yet."}
                action={canWrite ? <ServiceDialog currency={currency} /> : undefined}
              />
            ) : (
              <EmptyState icon={Package} title={emptyLine} />
            )
          }
        />
      </CardBody>
    </Card>
  );
}
