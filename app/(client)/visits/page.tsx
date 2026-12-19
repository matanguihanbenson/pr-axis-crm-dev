import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { VisitsContent } from "@/components/client/visits/VisitsContent";
import { VisitsSummaryCards } from "@/components/client/visits/VisitsSummaryCards";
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
import { readContactFilterName } from "@/lib/db/contact-filter";
import { listActiveServices } from "@/lib/db/services";
import { reportRange } from "@/lib/db/reports";
import { getVisitsPage } from "@/lib/db/visits";
import { parseReportRangeSlug, reportKeyForSlug } from "@/lib/report-links";
import { getServerSupabase } from "@/lib/supabase/server";
import { workWords } from "@/lib/visit-words";
import {
  knownVisitFilterId,
  parseVisitStatusFilter,
  visitStatusFilterLabel,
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
    contact?: string;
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
  const rangeSlug = parseReportRangeSlug(params.range);
  const range = rangeSlug
    ? reportRange(reportKeyForSlug(rangeSlug), today, timeZone)
    : null;
  const statusFilter = parseVisitStatusFilter(params.status);
  const view: VisitsView = range ? "past" : params.view === "past" ? "past" : "upcoming";
  const rawStaff = typeof params.staff === "string" ? params.staff : null;
  const rawService = typeof params.service === "string" ? params.service : null;
  const rawContact = typeof params.contact === "string" ? params.contact : null;
  const rawQ = typeof params.q === "string" ? params.q : null;
  const shapeStaff = z.uuid().safeParse(rawStaff).success ? rawStaff : null;
  const shapeService = z.uuid().safeParse(rawService).success ? rawService : null;
  const contactId = z.uuid().safeParse(rawContact).success ? rawContact : null;
  const q = visitsSearchText(rawQ ?? undefined);
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);

  const [visits, people, services, contactName] = await Promise.all([
    getVisitsPage(
      supabase,
      tenant.id,
      timeZone,
      currency,
      {
        view,
        staffUserId: shapeStaff,
        serviceId: shapeService,
        contactId,
        q,
        reportRange: range,
        statusFilter,
      },
      page,
    ),
    followUpAssignees(supabase),
    listActiveServices(supabase, tenant.id),
    readContactFilterName(supabase, tenant.id, contactId ?? undefined),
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
  if (!contactName.ok) {
    return <ClientPageFailure error={contactName.error} tenantId={tenant.id} module="appointment" />;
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
      contactId,
      page: nextPage,
      rangeSlug,
      statusFilter,
    });
  }
  const clearContactHref = visitsPageHref({
    view,
    q,
    staffUserId,
    serviceId,
    rangeSlug,
    statusFilter,
  });

  const rawChanged =
    (rawStaff ?? null) !== staffUserId ||
    (rawService ?? null) !== serviceId ||
    (rawContact ?? null) !== contactId;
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
            body={`Upcoming lists today and later, nearest first. Past lists ${words.lowerMany} before today, latest first. Filter by status, the person who handles the ${words.lowerOne}, service or date range to see the summary and the rows you need.`}
          />
        }
      />
      {range ? (
        <div className="mb-6">
          <ReportRangeLine
            title={range.title}
            clearHref={visitsPageHref({ view: "upcoming", contactId })}
            filter={
              statusFilter
                ? {
                    label: visitStatusFilterLabel(statusFilter),
                    href: visitsPageHref({ view: "upcoming", contactId }),
                  }
                : undefined
            }
          />
        </div>
      ) : null}
      <div className="mb-6">
        <VisitsSummaryCards
          summary={visits.data.summary}
          currency={visits.data.currency}
          workWord={tenant.work_word}
        />
      </div>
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
        initial={{
          staff: staffUserId ?? "",
          service: serviceId ?? "",
          contact: contactId ?? "",
          q,
          status: statusFilter ?? "",
          range: rangeSlug ?? "",
        }}
        viewHref={(nextView) => href(nextView)}
        pageHref={(nextPage) => href(view, nextPage)}
        clearHref={visitsPageHref({ view })}
        contact={contactId ? { name: contactName.data, clearHref: clearContactHref } : null}
        reportMode={Boolean(range)}
        workWord={tenant.work_word}
        exportParams={{
          view,
          staff: staffUserId ?? undefined,
          service: serviceId ?? undefined,
          contact: contactId ?? undefined,
          q: q || undefined,
          range: rangeSlug ?? undefined,
          status: statusFilter ?? undefined,
        }}
      />
    </>
  );
}
