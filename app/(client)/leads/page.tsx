import type { Metadata } from "next";
import { z } from "zod";
import { notFound, redirect } from "next/navigation";
import { AddLeadDialog } from "@/components/client/AddLeadDialog";
import { LeadSourceSummary } from "@/components/client/leads/LeadSourceSummary";
import { LeadsList } from "@/components/client/leads/LeadsList";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { getLeadsPage, isLeadSourceKey, LEAD_TABS, LEAD_PAGE_SIZE, type LeadTabKey } from "@/lib/db/leads-content";
import { withLastTouch } from "@/lib/db/lead-touches";
import { listLeadSources, pickUpLaterLeads } from "@/lib/db/leads";
import { getLeadSourceSummary } from "@/lib/db/lead-source-summary";
import { readPlanLimitState } from "@/lib/db/limits";
import {
  leadSourceShowLimit,
  parseLeadSourcePeriod,
} from "@/lib/lead-source-summary";
import { AppError } from "@/lib/errors";
import { foundRowLimitLine } from "@/lib/found-leads";
import { planLimitLine } from "@/lib/limits";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    page?: string;
    new?: string;
    q?: string;
    source?: string;
    period?: string;
    show?: string;
  }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "leads" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "leads");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const params = await searchParams;
  const tab: LeadTabKey = LEAD_TABS.find((value) => value === params.tab) ?? "all";
  const index = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const source =
    typeof params.source === "string" && isLeadSourceKey(params.source) ? params.source : "";
  const period = parseLeadSourcePeriod(params.period);
  const showLimit = leadSourceShowLimit(params.show);
  await pickUpLaterLeads(supabase, tenant.id);

  const day = dateInZone(new Date(), timeZone);
  const [page, sources, plan, sourceSummary] = await Promise.all([
    getLeadsPage(supabase, tenant.id, tab, timeZone, new Date(), index, { search, source }),
    listLeadSources(supabase, tenant.id),
    readPlanLimitState(supabase, tenant.id, { day }),
    getLeadSourceSummary(supabase, tenant.id, period, day, timeZone),
  ]);
  if (!page.ok) {
    return (
      <PageError
        failure={await logPageFailure(page.error, { tenantId: tenant.id, module: "leads" })}
      />
    );
  }
  if (!sourceSummary.ok) {
    return (
      <PanelError
        failure={await logPageFailure(sourceSummary.error, {
          tenantId: tenant.id,
          module: "leads",
        })}
      />
    );
  }

  const leadsData = await withLastTouch(supabase, tenant.id, page.data, timeZone);
  const pages = tab === "found" ? 0 : Math.ceil(leadsData.total / LEAD_PAGE_SIZE);
  const href = (target: number) => {
    const query = new URLSearchParams();
    if (tab !== "all") query.set("tab", tab);
    if (search) query.set("q", search);
    if (source) query.set("source", source);
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/leads?${text}` : "/leads";
  };
  if (index > 1 && index > pages) redirect(href(Math.max(1, pages)));
  const limitLine = plan.ok ? planLimitLine(plan.data, "contacts") : null;
  const searchLine = plan.ok ? planLimitLine(plan.data, "find_searches_day", { day }) : null;
  const rowLine = plan.ok ? foundRowLimitLine(plan.data) : null;
  return (
    <>
      <PageHeader
        title="Leads"
        description="Every inquiry, where it came from, and who is still waiting."
        info={
          <InfoPopover
            title="Leads"
            label="Leads"
            body="Each row is a person who wrote to you or booked. The band counts this week and says who still waits for a first reply. Mark contacted records that you answered."
          />
        }
        actions={
          sources.ok ? (
            <AddLeadDialog
              sources={sources.data}
              defaultOpen={params.new === "1"}
              closeHref={params.new === "1" ? "/leads" : undefined}
            />
          ) : null
        }
      />

      <LeadSourceSummary
        summary={sourceSummary.data}
        currency={tenant.currency_code ?? null}
        period={period}
        showLimit={showLimit}
        tab={tab}
        page={index}
        search={search}
        source={source}
      />

      <LeadsList
        initialTab={tab}
        initialPage={index}
        initialPeriod={period}
        initialSearch={search}
        initialSource={source}
        initialData={leadsData}
        limitLine={limitLine}
        searchLine={searchLine}
        rowLine={rowLine}
      />
    </>
  );
}
