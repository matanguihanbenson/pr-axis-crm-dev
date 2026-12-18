import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { VisitsContent } from "@/components/client/visits/VisitsContent";
import { BookingLinkCard } from "@/components/client/BookingLinkCard";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { ReportRangeLine } from "@/components/shared/ReportRangeLine";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { bookingSlotSettingsFrom, dateInZone } from "@/lib/booking";
import { readBookingLink } from "@/lib/db/booking-link";
import { followUpAssignees } from "@/lib/db/follow-up";
import { listActiveServices } from "@/lib/db/services";
import { reportRange } from "@/lib/db/reports";
import { getVisitsPage } from "@/lib/db/visits";
import { parseVisitsReportQuery } from "@/lib/report-links";
import { getServerSupabase } from "@/lib/supabase/server";
import { workWords } from "@/lib/visit-words";
import {
  knownVisitFilterId,
  visitsPageHref,
  visitsSearchText,
  type VisitsView,
} from "@/lib/visits-words";

export async function generateMetadata(): Promise<Metadata> {
  const session = await getClientSession();
  return { title: workWords(session.ok ? session.data.tenant.work_word : undefined).many };
}

export default async function VisitsPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    staff?: string;
    service?: string;
    q?: string;
    page?: string;
    range?: string;
    status?: string;
  }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant, role } = session.data;
  const words = workWords(tenant.work_word);
  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  await requireFeatureEnabled(tenant.id, "appointment", "calendar");

  const params = await searchParams;
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const currency = tenant.currency_code ?? null;
  const today = dateInZone(new Date(), timeZone);
  const reportQuery = parseVisitsReportQuery({ range: params.range, status: params.status });
  const report = reportQuery
    ? { ...reportQuery, range: reportRange(reportQuery.key, today, timeZone) }
    : null;
  const view: VisitsView = report ? "past" : params.view === "past" ? "past" : "upcoming";
  const rawStaff = typeof params.staff === "string" ? params.staff : null;
  const rawService = typeof params.service === "string" ? params.service : null;
  const rawQ = typeof params.q === "string" ? params.q : null;
  const shapeStaff = z.uuid().safeParse(rawStaff).success ? rawStaff : null;
  const shapeService = z.uuid().safeParse(rawService).success ? rawService : null;
  const q = visitsSearchText(rawQ ?? undefined);
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);

  const [visits, people, services] = await Promise.all([
    getVisitsPage(
      supabase,
      tenant.id,
      timeZone,
      currency,
      { view, staffUserId: shapeStaff, serviceId: shapeService, q, reportRange: report?.range ?? null },
      page,
    ),
    followUpAssignees(supabase),
    listActiveServices(supabase, tenant.id),
  ]);
  if (!visits.ok) {
    return <ClientPageFailure error={visits.error} tenantId={tenant.id} module="appointment" />;
  }
  if (!people.ok) {
    return <ClientPageFailure error={people.error} tenantId={tenant.id} module="appointment" />;
  }
  if (!services.ok) {
    return <ClientPageFailure error={services.error} tenantId={tenant.id} module="appointment" />;
  }

  const staffUserId = knownVisitFilterId(
    rawStaff ?? undefined,
    people.data.map((person) => person.id),
  );
  const serviceId = knownVisitFilterId(
    rawService ?? undefined,
    services.data.map((service) => service.id),
  );
  function href(nextView: VisitsView, nextPage = 1) {
    return visitsPageHref({
      view: nextView,
      q,
      staffUserId,
      serviceId,
      page: nextPage,
      rangeSlug: report?.slug ?? null,
      status: report ? "completed" : null,
    });
  }

  const rawChanged = (rawStaff ?? null) !== staffUserId || (rawService ?? null) !== serviceId;
  const qChanged = (rawQ ?? "") !== q;
  const targetPage = page > visits.data.pageCount ? visits.data.pageCount : page;
  if (rawChanged || qChanged || targetPage !== page) {
    redirect(href(view, targetPage));
  }

  const bookingEnabled = (await getEnabledModuleIds(tenant.id)).includes("booking_page");
  const bookingLink = bookingEnabled ? await readBookingLink(tenant.id) : null;

  return (
    <>
      <PageHeader
        title={words.many}
        description={`Every ${words.lowerOne} today and later, and every ${words.lowerOne} before today.`}
        info={
          <InfoPopover
            title={words.many}
            body={`Upcoming lists today and later, nearest first. Past lists ${words.lowerMany} before today, latest first. Filter by the person who handles the ${words.lowerOne} or by service.`}
          />
        }
      />
      {report ? (
        <div className="mb-6">
          <ReportRangeLine
            title={report.range.title}
            clearHref="/visits"
            filter={{ label: "Completed visits", href: "/visits" }}
          />
        </div>
      ) : null}
      {bookingLink?.ok ? (
        <div className="mb-6">
          <BookingLinkCard
            url={bookingLink.data.url}
            active={bookingLink.data.active}
            canWrite={can(role, "settings.write")}
            settings={bookingSlotSettingsFrom(tenant)}
            businessHours={tenant.business_hours}
          />
        </div>
      ) : null}
      <VisitsContent
        data={visits.data}
        people={people.data.map((person) => ({ id: person.id, label: person.label }))}
        services={services.data.map((service) => ({ id: service.id, name: service.name }))}
        initial={{ staff: staffUserId ?? "", service: serviceId ?? "", q }}
        viewHref={(nextView) => href(nextView)}
        pageHref={(nextPage) => href(view, nextPage)}
        clearHref={report ? "/visits" : href(view)}
        reportMode={Boolean(report)}
        workWord={tenant.work_word}
        exportParams={{
          view,
          staff: staffUserId ?? undefined,
          service: serviceId ?? undefined,
          q: q || undefined,
          range: report?.slug,
          status: report ? "completed" : undefined,
        }}
      />
    </>
  );
}
