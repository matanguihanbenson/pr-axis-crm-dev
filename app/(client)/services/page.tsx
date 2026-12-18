import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { Pagination } from "@/components/shared/Pagination";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { ServiceDetails } from "@/components/client/services/ServiceDetails";
import { ServiceDialog } from "@/components/client/services/ServiceDialog";
import { ServicesContent } from "@/components/client/services/ServicesContent";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { getServicesPage, SERVICES_PER_PAGE } from "@/lib/db/services";
import { parseServicesAvailability } from "@/lib/services-words";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Services" };

export default async function ServicesPage({ searchParams }: {
  searchParams: Promise<{ service?: string; page?: string; q?: string; availability?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "services" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "services");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "services",
        })}
      />
    );
  }

  const params = await searchParams;
  const selected = z.uuid().optional().safeParse(params.service);
  if (!selected.success) notFound();
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const availability = parseServicesAvailability(params.availability);
  const modules = await getEnabledModuleIds(tenant.id);
  const bookingLinks = modules.includes("booking_page");
  const bookingsEnabled = bookingLinks || modules.includes("appointment");
  const content = await getServicesPage(supabase, tenant.id, new Date(), {
    page, serviceId: selected.data, bookingsEnabled, business: tenant, search: query, availability,
  });
  if (!content.ok) {
    return (
      <PanelError
        failure={await logPageFailure(content.error, { tenantId: tenant.id, module: "services" })}
      />
    );
  }

  const data = content.data;
  const canWrite = can(role, "settings.write");
  const href = (index: number) => {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (availability) next.set("availability", availability);
    if (index > 1) next.set("page", String(index));
    const text = next.toString();
    return text ? `/services?${text}` : "/services";
  };
  if (selected.data) {
    const service = data.rows[0];
    if (!service) notFound();
    return (
      <>
        <PageHeader
          backHref={href(page)}
          breadcrumbs={[{ label: "Services", href: href(page) }, { label: service.name }]}
          actions={canWrite ? <ServiceDialog service={service} currency={data.currency} /> : undefined}
        />
        <ServiceDetails
          service={service}
          currency={data.currency}
          detail={data.detail}
          timeZone={tenant.timezone ?? "UTC"}
          bookingLinks={bookingLinks}
        />
      </>
    );
  }
  const pages = Math.ceil(data.total / SERVICES_PER_PAGE);
  if (page > 1 && page > pages) redirect(href(Math.max(1, pages)));

  return (
    <>
      <PageHeader
        title="Services"
        description="Prices, duration and availability for the work you offer."
        info={<InfoPopover title="Services" body="Open a service to see its full description and pricing. You can keep a service on file when you stop offering it." />}
        actions={
          <div className="flex items-center gap-2">
            <DownloadCsvButton kind="services" />
            {canWrite ? <ServiceDialog currency={data.currency} /> : null}
          </div>
        }
      />
      <ServicesContent
        {...data}
        page={page}
        bookingsEnabled={bookingsEnabled}
        canWrite={canWrite}
        query={query}
        availability={availability}
      />
      {pages > 1 && (
        <footer className="mt-3 flex justify-center text-xs">
          <Pagination page={page} pages={pages} href={href} />
        </footer>
      )}
    </>
  );
}
