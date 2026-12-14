import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AddLeadDialog } from "@/components/client/AddLeadDialog";
import { LeadsBand } from "@/components/client/leads/LeadsBand";
import { LeadsList } from "@/components/client/leads/LeadsList";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getLeadsPage, LEAD_TABS, type LeadTabKey } from "@/lib/db/leads-content";
import { listLeadSources, pickUpLaterLeads } from "@/lib/db/leads";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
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
  const timeZone = tenant.timezone ?? "Asia/Manila";
  await pickUpLaterLeads(supabase, tenant.id);

  const [page, sources] = await Promise.all([
    getLeadsPage(supabase, tenant.id, tab, timeZone),
    listLeadSources(supabase, tenant.id),
  ]);
  if (!page.ok) {
    return (
      <PageError
        failure={await logPageFailure(page.error, { tenantId: tenant.id, module: "leads" })}
      />
    );
  }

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
              sources={sources.data.map((row) => ({ value: row.key, label: row.label }))}
            />
          ) : null
        }
      />

      <LeadsBand band={page.data.band} />
      <LeadsList groups={page.data.groups} tabs={page.data.tabs} tab={tab} />
    </>
  );
}
