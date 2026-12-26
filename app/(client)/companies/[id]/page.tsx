import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarPlus, FileText, ReceiptText } from "lucide-react";
import { z } from "zod";
import { CompanyEditDialog } from "@/components/client/CompanyEditDialog";
import { ContactFields } from "@/components/client/ContactFields";
import { CompanyTimelinePanel } from "@/components/client/CompanyTimeline";
import { CompanyContentBlocks } from "@/components/client/company/CompanyContentBlocks";
import { CompanyDocumentsCard } from "@/components/client/company/CompanyDocumentsCard";
import { CompanyHeaderCard } from "@/components/client/company/CompanyHeaderCard";
import { CompanyOverviewCards } from "@/components/client/company/CompanyOverviewCards";
import { RecordFiles } from "@/components/client/files/RecordFiles";
import { InvoiceRepeats } from "@/components/client/invoices/InvoiceRepeats";
import { ProjectsBlock } from "@/components/client/projects/ProjectsBlock";
import { Button } from "@/components/ui/Button";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { can, isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledFeatureKeys, getEnabledModuleIds } from "@/lib/auth/session";
import { customerSinceWords, getCompanyContent } from "@/lib/db/company-content";
import {
  COMPANY_TIMELINE_MAX_PAGE,
  COMPANY_TIMELINE_PAGE_SIZE,
  getCompanyTimelinePage,
} from "@/lib/db/company-timeline";
import { listCompanyDocuments } from "@/lib/db/company-documents";
import { getCompanyOverview } from "@/lib/db/company-overview";
import { listCustomerInvoiceRepeats } from "@/lib/db/customer-invoice-repeats";
import { listProjectsForCompany } from "@/lib/db/projects";
import { readRecordFields } from "@/lib/db/custom-fields";
import { listRecordFiles } from "@/lib/db/record-files";
import { isFileStorageConfigured } from "@/lib/file-storage";
import { todayIn } from "@/lib/db/quotes";
import { featureKey } from "@/lib/modules";
import { PROJECTS_EMPTY } from "@/lib/projects";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Company" };

const options = z.object({
  tl: z.union([z.string(), z.array(z.string())]).optional(),
});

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
  if (!z.uuid().safeParse(id).success) notFound();
  const tenantId = tenant.id;
  const timeZone = tenant.timezone ?? "UTC";
  const [enabled, features, rawOptions] = await Promise.all([
    getEnabledModuleIds(tenantId),
    getEnabledFeatureKeys(tenantId),
    searchParams,
  ]);
  const hasMessages = features.includes(featureKey("instant_reply", "messages"));
  const hasPipeline = features.includes(featureKey("core_crm", "pipeline"));
  const hasCalendar = features.includes(featureKey("appointment", "calendar"));
  const hasQuotes = features.includes(featureKey("core_crm", "quotes"));
  const hasProjects = features.includes(featureKey("core_crm", "projects"));
  const hasTasks = features.includes(featureKey("core_crm", "tasks"));
  const bookingAvailable = enabled.includes("booking_page");
  const showActivity = role === "client_admin";
  const now = new Date();
  const today = todayIn(timeZone, now);
  const { tl: tlRaw } = options.parse(rawOptions);
  const tl = Array.isArray(tlRaw) ? tlRaw[0] : tlRaw;
  const timelinePage = Math.min(
    COMPANY_TIMELINE_MAX_PAGE,
    Math.max(1, Number.parseInt(tl ?? "1", 10) || 1),
  );

  const [content, timeline, repeats, projects, companyFields, overview, files, documents] =
    await Promise.all([
    getCompanyContent(supabase, tenantId, id, enabled, timeZone, tenant.currency_code),
    getCompanyTimelinePage(supabase, tenantId, id, {
      limit: timelinePage * COMPANY_TIMELINE_PAGE_SIZE,
      page: timelinePage,
      timeZone,
      now,
      today,
      currency: tenant.currency_code ?? null,
      workWord: tenant.work_word,
      bookingDetailsAvailable: bookingAvailable,
      features: {
        hasMessages,
        hasPipeline,
        hasCalendar: hasCalendar || bookingAvailable,
        hasQuotes,
      },
    }),
    hasQuotes ? listCustomerInvoiceRepeats(supabase, tenantId, { companyId: id }) : null,
    hasProjects ? listProjectsForCompany(supabase, tenantId, id) : null,
    readRecordFields(supabase, tenantId, "company", id, tenant.currency_code),
    getCompanyOverview(supabase, tenantId, id, {
      timeZone,
      now,
      today,
      currency: tenant.currency_code ?? null,
      bookingDetailsAvailable: bookingAvailable,
      includeActivity: showActivity,
      features: { hasQuotes, hasTasks, hasCalendar },
    }),
    listRecordFiles(supabase, tenantId, { kind: "company", id }),
    hasQuotes
      ? listCompanyDocuments(supabase, tenantId, id, {
          today,
          timeZone,
          currency: tenant.currency_code ?? null,
        })
      : null,
  ]);

  const header = (
    <PageHeader
      title={content.ok && content.data ? content.data.company.name : "Company"}
      description={
        content.ok && content.data
          ? customerSinceWords(content.data.company.created_at, timeZone)
          : undefined
      }
      backHref="/companies"
      breadcrumbs={[{ label: "Companies", href: "/companies" }]}
    />
  );

  if (!content.ok) {
    return (
      <>
        {header}
        <PanelError
          failure={await logPageFailure(content.error, {
            tenantId,
            module: "companies",
          })}
        />
      </>
    );
  }
  if (!content.data) notFound();
  if (!timeline.ok) {
    return (
      <>
        <PageHeader
          title={content.data.company.name}
          description={customerSinceWords(content.data.company.created_at, timeZone)}
          backHref="/companies"
          breadcrumbs={[{ label: "Companies", href: "/companies" }]}
        />
        <PanelError
          failure={await logPageFailure(timeline.error, {
            tenantId,
            module: "companies",
          })}
        />
      </>
    );
  }
  if (!timeline.data) notFound();

  const record = content.data.company;
  const repeatsFailure =
    repeats && !repeats.ok
      ? await logPageFailure(repeats.error, { tenantId, module: "quotes" })
      : null;
  const projectsFailure =
    projects && !projects.ok
      ? await logPageFailure(projects.error, { tenantId, module: "projects" })
      : null;
  const fieldsFailure = companyFields.ok
    ? null
    : await logPageFailure(companyFields.error, { tenantId, module: "companies" });
  const overviewFailure = overview.ok
    ? null
    : await logPageFailure(overview.error, { tenantId, module: "companies" });
  const filesFailure = files.ok
    ? null
    : await logPageFailure(files.error, { tenantId, module: "companies" });
  const documentsFailure =
    documents && !documents.ok
      ? await logPageFailure(documents.error, { tenantId, module: "quotes" })
      : null;
  const canWriteContacts = can(role, "contacts.write");
  const canWriteQuotes = hasQuotes && can(role, "settings.write");

  return (
    <>
      <PageHeader
        backHref="/companies"
        breadcrumbs={[{ label: "Companies", href: "/companies" }, { label: record.name }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canWriteContacts ? (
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
            ) : null}
            {canWriteQuotes ? (
              <Button
                href="/quotes/new"
                size="sm"
                icon={<FileText className="size-4" aria-hidden />}
                className="min-h-11"
              >
                New quote
              </Button>
            ) : null}
            {canWriteQuotes ? (
              <Button
                href="/quotes?status=accepted"
                size="sm"
                icon={<ReceiptText className="size-4" aria-hidden />}
                className="min-h-11"
              >
                New invoice
              </Button>
            ) : null}
            {hasCalendar && canWriteContacts ? (
              <Button
                href="/calendar?new=1"
                size="sm"
                icon={<CalendarPlus className="size-4" aria-hidden />}
                className="min-h-11"
              >
                Book a visit
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="space-y-4">
        <CompanyHeaderCard
          company={{
            id: record.id,
            name: record.name,
            logoUrl: timeline.data.company.logoUrl,
            phone: record.phone,
            website: record.website,
            createdAt: record.created_at,
          }}
          facts={content.data.header}
          timeZone={timeZone}
          canEditLogo={canWriteContacts}
        />
        {overview.ok ? (
          <CompanyOverviewCards
            overview={overview.data}
            timeZone={timeZone}
            showActivity={showActivity}
            now={now}
          />
        ) : overviewFailure ? (
          <PanelError failure={overviewFailure} />
        ) : null}
        {documents && (documents.ok ? (
          <CompanyDocumentsCard documents={documents.data} />
        ) : documentsFailure ? (
          <PanelError failure={documentsFailure} />
        ) : null)}
        <CompanyTimelinePanel
          data={timeline.data}
          timeZone={timeZone}
          baseHref={`/companies/${id}`}
        />
        <CompanyContentBlocks
          content={content.data}
          timeline={timeline.data}
          timeZone={timeZone}
          enabled={enabled}
        />
        {files.ok ? (
          <RecordFiles
            target={{ kind: "company", id: record.id }}
            files={files.data}
            canWrite={canWriteContacts}
            storageReady={isFileStorageConfigured()}
          />
        ) : filesFailure ? (
          <PanelError failure={filesFailure} />
        ) : null}
        {repeats && (repeats.ok ? (
          <InvoiceRepeats
            repeats={repeats.data}
            canWrite={can(role, "settings.write")}
            context="customer"
          />
        ) : repeatsFailure ? (
          <PanelError failure={repeatsFailure} />
        ) : null)}
        {projects && (projects.ok ? (
          <ProjectsBlock
            projects={projects.data}
            timeZone={timeZone}
            currency={tenant.currency_code ?? null}
            emptyLine={PROJECTS_EMPTY.company}
            defaultCompany={{ id: record.id, label: record.name }}
          />
        ) : projectsFailure ? (
          <PanelError failure={projectsFailure} />
        ) : null)}
        {companyFields.ok ? (
          <ContactFields fields={companyFields.data.fields} currency={tenant.currency_code ?? null} />
        ) : fieldsFailure ? (
          <PanelError failure={fieldsFailure} />
        ) : null}
      </div>
    </>
  );
}
