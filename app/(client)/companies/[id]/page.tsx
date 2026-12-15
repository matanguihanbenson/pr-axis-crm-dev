import { z } from "zod";
import { ActivityFeed } from "@/components/shared/ActivityFeed";
import { activityCursorParam } from "@/lib/activity-cursor";
import { readActivityPage } from "@/lib/db/contacts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CompanyEditDialog } from "@/components/client/CompanyEditDialog";
import { ContactFields } from "@/components/client/ContactFields";
import { CompanyContentBlocks } from "@/components/client/company/CompanyContentBlocks";
import { CompanyMoneyBlock } from "@/components/client/company/CompanyMoneyBlock";
import { InvoiceRepeats } from "@/components/client/invoices/InvoiceRepeats";
import { ProjectsBlock } from "@/components/client/projects/ProjectsBlock";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { can, isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledFeatureKeys, getEnabledModuleIds } from "@/lib/auth/session";
import { customerSinceWords, getCompanyContent } from "@/lib/db/company-content";
import { getCompanyMoney } from "@/lib/db/money";
import { listCustomerInvoiceRepeats } from "@/lib/db/customer-invoice-repeats";
import { dateInZone } from "@/lib/booking";
import { listProjectsForCompany } from "@/lib/db/projects";
import { readRecordFields } from "@/lib/db/custom-fields";
import { featureKey } from "@/lib/modules";
import { PROJECTS_EMPTY } from "@/lib/projects";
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
  const features = await getEnabledFeatureKeys(tenant.id);
  const invoicesOn = features.includes(featureKey("core_crm", "quotes"));
  const money = invoicesOn
    ? await getCompanyMoney(supabase, tenant.id, id, dateInZone(new Date(), timeZone))
    : null;
  const moneyFailure = money && !money.ok
    ? await logPageFailure(money.error, { tenantId: tenant.id, module: "quotes" })
    : null;
  const repeats = invoicesOn
    ? await listCustomerInvoiceRepeats(supabase, tenant.id, { companyId: id })
    : null;
  const repeatsFailure = repeats && !repeats.ok
    ? await logPageFailure(repeats.error, { tenantId: tenant.id, module: "quotes" })
    : null;
  const projectsOn = features.includes(featureKey("core_crm", "projects"));
  const projects = projectsOn ? await listProjectsForCompany(supabase, tenant.id, id) : null;
  const projectsFailure = projects && !projects.ok
    ? await logPageFailure(projects.error, { tenantId: tenant.id, module: "projects" })
    : null;
  const companyFields = await readRecordFields(supabase, tenant.id, "company", id, tenant.currency_code);
  const fieldsFailure = companyFields.ok
    ? null
    : await logPageFailure(companyFields.error, { tenantId: tenant.id, module: "companies" });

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
            fields={companyFields.ok ? companyFields.data.fields : []}
            currency={tenant.currency_code ?? null}
          />
        }
      />

      <div className="space-y-4">
        {invoicesOn && (
          money?.ok ? (
            <CompanyMoneyBlock
              companyId={id}
              owedCents={money.data.owedCents}
              owedCount={money.data.owedCount}
              hasInvoices={money.data.hasInvoices}
              currency={tenant.currency_code ?? null}
            />
          ) : moneyFailure ? (
            <PanelError failure={moneyFailure} />
          ) : null
        )}
        {invoicesOn && (
          repeats?.ok ? (
            <InvoiceRepeats
              repeats={repeats.data}
              canWrite={can(role, "settings.write")}
              context="customer"
            />
          ) : repeatsFailure ? (
            <PanelError failure={repeatsFailure} />
          ) : null
        )}
        {projectsOn && (
          projects?.ok ? (
            <ProjectsBlock
              projects={projects.data}
              timeZone={timeZone}
              currency={tenant.currency_code ?? null}
              emptyLine={PROJECTS_EMPTY.company}
              defaultCompany={{ id: record.id, label: record.name }}
            />
          ) : projectsFailure ? (
            <PanelError failure={projectsFailure} />
          ) : null
        )}
        <CompanyContentBlocks data={content.data} timeZone={timeZone} enabled={enabled} />

        {companyFields.ok ? (
          <ContactFields fields={companyFields.data.fields} currency={tenant.currency_code ?? null} />
        ) : fieldsFailure ? (
          <PanelError failure={fieldsFailure} />
        ) : null}

        {activity.ok ? (
          <ActivityFeed {...activity.data} timeZone={timeZone} baseHref={`/companies/${id}`} hasCursor={!!(before || after)} />
        ) : activityFailure && <PanelError failure={activityFailure} />}
      </div>
    </>
  );
}
