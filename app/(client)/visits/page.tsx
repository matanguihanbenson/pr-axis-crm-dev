import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { VisitsContent } from "@/components/client/visits/VisitsContent";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { followUpAssignees } from "@/lib/db/follow-up";
import { listActiveServices } from "@/lib/db/services";
import { getVisitsPage } from "@/lib/db/visits";
import { getServerSupabase } from "@/lib/supabase/server";
import { workWords } from "@/lib/visit-words";
import type { VisitsView } from "@/lib/visits-words";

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
  }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant } = session.data;
  const words = workWords(tenant.work_word);
  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  await requireFeatureEnabled(tenant.id, "appointment", "calendar");

  const params = await searchParams;
  const view: VisitsView = params.view === "past" ? "past" : "upcoming";
  const staffUserId = z.uuid().safeParse(params.staff).success ? (params.staff as string) : null;
  const serviceId = z.uuid().safeParse(params.service).success ? (params.service as string) : null;
  const q = z.string().trim().max(120).catch("").parse(params.q ?? "");
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const currency = tenant.currency_code ?? null;

  function href(nextView: VisitsView, nextPage = 1) {
    const search = new URLSearchParams();
    if (nextView === "past") search.set("view", "past");
    if (q) search.set("q", q);
    if (staffUserId) search.set("staff", staffUserId);
    if (serviceId) search.set("service", serviceId);
    if (nextPage > 1) search.set("page", String(nextPage));
    const text = search.toString();
    return text ? `/visits?${text}` : "/visits";
  }

  const [visits, people, services] = await Promise.all([
    getVisitsPage(
      supabase,
      tenant.id,
      timeZone,
      currency,
      { view, staffUserId, serviceId, q },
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

  if (page > 1 && page > visits.data.pageCount) {
    redirect(href(view, visits.data.pageCount));
  }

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
      <VisitsContent
        data={visits.data}
        people={people.data.map((person) => ({ id: person.id, label: person.label }))}
        services={services.data.map((service) => ({ id: service.id, name: service.name }))}
        initial={{ staff: staffUserId ?? "", service: serviceId ?? "", q }}
        viewHref={(nextView) => href(nextView)}
        pageHref={(nextPage) => href(view, nextPage)}
        clearHref={href(view)}
        workWord={tenant.work_word}
      />
    </>
  );
}
