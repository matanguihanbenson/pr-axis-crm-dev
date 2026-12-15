import { z } from "zod";
import { ActivityFeed } from "@/components/shared/ActivityFeed";
import { activityCursorParam } from "@/lib/activity-cursor";
import { readActivityPage } from "@/lib/db/contacts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CompanyEditDialog } from "@/components/client/CompanyEditDialog";
import { CompanyContentBlocks } from "@/components/client/company/CompanyContentBlocks";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { customerSinceWords, getCompanyContent } from "@/lib/db/company-content";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Company" };

const options = z.object({ before: activityCursorParam, after: activityCursorParam });

export default async function CompanyPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError
        ? session.error
        : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "companies" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const { id } = await params;
  const timeZone = tenant.timezone ?? "UTC";
  const enabled = await getEnabledModuleIds(tenant.id);
  const content = await getCompanyContent(supabase, tenant.id, id, enabled, timeZone, tenant.currency_code);
  if (!content.ok) {
    return (
      <>
        <PageHeader
          title="Company"
          backHref="/companies"
          breadcrumbs={[{ label: "Companies", href: "/companies" }]}
        />
        <PanelError
          failure={await logPageFailure(content.error, {
            tenantId: tenant.id,
            module: "companies",
          })}
        />
      </>
    );
  }
  if (!content.data) notFound();

  const record = content.data.company;
  const { before, after } = options.parse(await searchParams);
  const activity = await readActivityPage(supabase, tenant.id, { companyId: id }, enabled, before ?? after, !before && !!after);
  const activityFailure = activity.ok ? null : await logPageFailure(activity.error, { tenantId: tenant.id, module: "companies" });

  return (
    <>
      <PageHeader
        title={record.name}
        description={customerSinceWords(record.created_at, timeZone)}
        backHref="/companies"
        breadcrumbs={[{ label: "Companies", href: "/companies" }, { label: record.name }]}
        actions={
          <CompanyEditDialog
            company={{
              id: record.id,
              name: record.name,
              phone: record.phone,
              email: record.email,
              website: record.website,
            }}
          />
        }
      />

      <div className="space-y-4">
        <CompanyContentBlocks data={content.data} timeZone={timeZone} enabled={enabled} />

        {activity.ok ? (
          <ActivityFeed {...activity.data} timeZone={timeZone} baseHref={`/companies/${id}`} hasCursor={!!(before || after)} />
        ) : activityFailure && <PanelError failure={activityFailure} />}
      </div>
    </>
  );
}
