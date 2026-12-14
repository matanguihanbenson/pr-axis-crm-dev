import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { requireModuleEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import {
  appointmentsSentence,
  bestSourceSentence,
  busiestSentence,
  getReports,
  moneyShort,
  openSentence,
  peopleSentence,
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

function Block({ title, sentence }: { title: string; sentence: string }) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody className="border-t border-hairline">
        <p className="text-sm text-ink">{sentence}</p>
      </CardBody>
    </Card>
  );
}

function ServicesTable({ data }: { data: ReportData }) {
  if (data.services.length === 0) {
    return <p className="text-sm text-muted">{servicesEmpty(data)}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-card border border-hairline bg-surface">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-hairline text-left text-xs text-muted">
            <th scope="col" className="px-4 py-2 font-medium">
              Service
            </th>
            <th scope="col" className="px-4 py-2 text-right font-medium">
              Times booked
            </th>
            <th scope="col" className="px-4 py-2 text-right font-medium">
              Money it brought
            </th>
          </tr>
        </thead>
        <tbody>
          {data.services.map((row) => (
            <tr key={row.label} className="border-b border-hairline last:border-b-0">
              <td className="px-4 py-2 text-ink">{row.label}</td>
              <td className="px-4 py-2 text-right tabular-nums text-ink">{row.booked}</td>
              <td className="px-4 py-2 text-right tabular-nums text-ink">
                {moneyShort(row.amount, data.currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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

  return (
    <>
      <PageHeader title="Reports" description="What happened in a range, counted from your own rows." />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {RANGES.map((range) => (
            <Link
              key={range.key}
              href={`/reports?range=${range.key}`}
              aria-current={range.key === key ? "page" : undefined}
              className={
                range.key === key
                  ? "rounded-control border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-on-accent"
                  : "rounded-control border border-hairline bg-surface px-3 py-1.5 text-xs text-ink hover:border-accent"
              }
            >
              {range.label}
            </Link>
          ))}
        </div>

        <p className="text-sm text-muted">
          {data.range.title}: {rangeDates(data.range)}. Every number below counts this business only.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <Block title="Money won" sentence={wonSentence(data)} />
          <Block title="Money still open" sentence={openSentence(data)} />
          <Block title="People who came in" sentence={peopleSentence(data)} />
          <Block title="Appointments" sentence={appointmentsSentence(data)} />
          <Block title="Busiest meeting types" sentence={busiestSentence(data)} />
          <Block title="Best source by people served" sentence={bestSourceSentence(data)} />
        </div>

        <Card>
          <CardHeader
            title="Each service"
            description="How many times it was booked in the range, and the money won from the people served in it."
          />
          <CardBody className="border-t border-hairline">
            <ServicesTable data={data} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
