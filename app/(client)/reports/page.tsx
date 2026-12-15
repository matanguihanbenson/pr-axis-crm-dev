import type { Metadata } from "next";
import { CalendarDays, ChartColumn, CircleDollarSign, UsersRound } from "lucide-react";
import { ComparisonBars } from "@/components/shared/ComparisonBars";
import { EmptyState } from "@/components/shared/EmptyState";
import { DataTable } from "@/components/shared/DataTable";
import { RowActions } from "@/components/shared/RowActions";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { requireModuleEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import {
  bestSourceSentence,
  getReports,
  moneyShort,
  openSentence,
  rangeDates,
  servicesEmpty,
  wonSentence,
  type ReportData,
  type ReportKey,
} from "@/lib/db/reports";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Reports" };

const RANGES: Array<{ key: ReportKey; label: string }> = [
  { key: "this_month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "this_year", label: "This year" },
];

const rangeKey = z.enum(["this_month", "last_month", "this_year"]).catch("this_month");

function ServiceBreakdown({ data }: { data: ReportData }) {
  return (
    <Card>
      <CardHeader
        title="Each service"
        icon={<ChartColumn className="size-4" />}
        description="Bookings by meeting type and the money won from people served."
      />
      <CardBody flush className="border-t border-hairline">
        <DataTable
          embedded
          rows={data.services}
          getRowKey={(row) => row.label}
          actions={(row) => (
            <RowActions
              name={row.label}
              items={[{ label: "Copy service name", icon: "copy", copyText: row.label }]}
            />
          )}
          empty={<p className="px-4 py-3 text-sm text-muted">{servicesEmpty(data)}</p>}
          columns={[
            { key: "service", header: "Service", render: (row) => row.label },
            {
              key: "booked",
              header: "Times booked",
              numeric: true,
              render: (row) => row.booked,
            },
            {
              key: "won",
              header: "Money won",
              numeric: true,
              className: "font-medium",
              render: (row) => moneyShort(row.amount, data.currency),
            },
          ]}
        />
      </CardBody>
    </Card>
  );
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "reports" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireModuleEnabled(tenant.id, "core_crm");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "reports",
        })}
      />
    );
  }

  const params = await searchParams;
  const key = rangeKey.parse(params.range);
  const today = dateInZone(new Date(), tenant.timezone ?? "UTC");
  const result = await getReports(supabase, tenant.id, {
    key,
    today,
    currency: tenant.currency_code,
  });

  if (!result.ok) {
    return (
      <PanelError
        failure={await logPageFailure(result.error, { tenantId: tenant.id, module: "reports" })}
      />
    );
  }

  const data = result.data;
  const { appointments, people, won, open } = data;
  const outcomes = [
    { key: "kept", label: "Confirmed or completed", count: appointments.kept },
    { key: "cancelled", label: "Canceled", count: appointments.cancelled },
    { key: "noShow", label: "No-show", count: appointments.noShow },
  ];

  return (
    <>
      <PageHeader
        title="Reports"
        description="Deals, new people and appointments for your business."
        info={
          <InfoPopover
            title="Reports"
            label="Reports"
            body="The date range applies to wins, new people and bookings. Open deals show what is in your pipeline now."
          />
        }
      />
      <section aria-label="Reports" className="grid min-w-0 grid-cols-1 gap-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <ViewSwitcher
            label="Report range"
            items={RANGES.map((range) => ({
              value: range.key,
              label: range.label,
              href: `/reports?range=${range.key}`,
              isActive: range.key === key,
            }))}
          />
          <p className="text-xs tabular-nums text-muted">{rangeDates(data.range)}</p>
        </header>

        <Card>
          <CardHeader title="Deals" icon={<CircleDollarSign className="size-4" />} />
          <dl className="grid grid-cols-1 gap-px border-t border-hairline bg-hairline md:grid-cols-2">
            <Stat
              className="bg-surface px-4 py-3"
              label="Money won"
              value={
                <>
                  {moneyShort(won.amount, data.currency)}
                  <p className="mt-1 text-xs font-normal text-muted">{wonSentence(data)}</p>
                </>
              }
            />
            <Stat
              className="bg-surface px-4 py-3"
              label="Money still open today"
              value={
                <>
                  {moneyShort(open.amount, data.currency)}
                  <p className="mt-1 text-xs font-normal text-muted">{openSentence(data)}</p>
                </>
              }
            />
          </dl>
        </Card>

        <section aria-label="People and appointments" className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="People who came in"
              icon={<UsersRound className="size-4" />}
              description="New contacts by source"
              action={<strong className="text-lg tabular-nums">{people.total}</strong>}
            />
            <CardBody className="border-t border-hairline">
              {people.rows.length ? (
                <ComparisonBars rows={people.rows} label="New contacts by source" />
              ) : (
                <EmptyState
                  compact
                  icon={UsersRound}
                  title={`No new contacts ${data.range.label}.`}
                />
              )}
            </CardBody>
            <footer className="border-t border-hairline bg-raised/40 px-4 py-3">
              <h3 className="text-xs font-medium text-ink">Best source by people served</h3>
              <p className="mt-1 text-xs text-muted">{bestSourceSentence(data)}</p>
            </footer>
          </Card>

          <Card>
            <CardHeader
              title="Appointments"
              description="Created in this period"
              icon={<CalendarDays className="size-4" />}
              action={<strong className="text-lg tabular-nums">{appointments.made}</strong>}
            />
            <CardBody className="border-t border-hairline">
              <h3 className="mb-3 text-xs font-medium text-muted">Scheduled to start in this period</h3>
              {outcomes.some((row) => row.count > 0) ? (
                <ComparisonBars rows={outcomes} label="Appointments by status" />
              ) : (
                <EmptyState
                  compact
                  icon={CalendarDays}
                  title="No confirmed, completed, canceled or missed appointments."
                />
              )}
            </CardBody>
          </Card>
        </section>

        <ServiceBreakdown data={data} />
      </section>
    </>
  );
}
