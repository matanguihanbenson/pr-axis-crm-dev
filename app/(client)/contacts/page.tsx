import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Archive, Upload } from "lucide-react";
import { AddPersonDialog } from "@/components/client/AddPersonDialog";
import { ContactsBrowser } from "@/components/client/ContactsBrowser";
import { Button } from "@/components/ui/Button";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { PageError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { PanelSkeleton } from "@/components/shared/PanelSkeleton";
import { parseSort } from "@/components/shared/DataTable";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import {
  CONTACTS_PAGE_SIZE,
  contactsArchivedRedirect,
  isContactStripFilter,
} from "@/lib/contacts-list";
import { countContacts, listContacts, listContactTags } from "@/lib/db/contacts";
import { query } from "@/lib/db/result";
import { getContactsStripSummary } from "@/lib/db/contacts-summary";
import { listCompanies } from "@/lib/db/companies";
import { readPlanLimitLine } from "@/lib/db/limits";
import { markNavLinkSeen } from "@/lib/db/nav-seen";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";
import { info as coreInfo } from "@/features/core_crm/info";

export const metadata: Metadata = { title: "Contacts" };

type SearchParams = {
  q?: string;
  company?: string;
  tag?: string;
  deleted?: string;
  filter?: string;
  archived?: string;
  sort?: string;
  dir?: string;
  page?: string;
  new?: string;
};

async function ContactsData({
  tenantId,
  canExport,
  timeZone,
  currency,
  params,
}: {
  tenantId: string;
  canExport: boolean;
  timeZone: string;
  currency: string;
  params: SearchParams;
}) {
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  }

  const filter = isContactStripFilter(params.filter) ? params.filter : null;
  const showDeleted = params.deleted === "on" && !filter;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const today = dateInZone(new Date(), timeZone);
  const visibility = {
    lifecycle: "won" as const,
    includeDeleted: showDeleted,
    includeArchived: false,
  };

  const [summary, allTotal, companies, tags, limitLine] = await Promise.all([
    getContactsStripSummary(supabase, tenantId, { today, timeZone }),
    countContacts(supabase, tenantId, visibility),
    listCompanies(supabase, tenantId),
    listContactTags(supabase, tenantId),
    readPlanLimitLine(supabase, tenantId, "contacts"),
  ]);
  const stripSummary = summary.ok ? summary.data : null;
  let owedCompanyCount = 0;
  if (filter === "owed" && stripSummary && stripSummary.owedContactIds.length > 0) {
    const owedPeople = await query<Array<{ company_id: string | null }>>(() =>
      supabase
        .from("contacts")
        .select("company_id")
        .eq("tenant_id", tenantId)
        .in("id", stripSummary.owedContactIds),
    );
    if (owedPeople.ok) {
      owedCompanyCount = new Set(
        owedPeople.data.map((row) => row.company_id).filter((id): id is string => Boolean(id)),
      ).size;
    }
  }
  const filters = {
    ...visibility,
    search: params.q,
    companyId: params.company,
    tag: params.tag,
    filter,
    today,
    timeZone,
    owedContactIds:
      filter === "owed" && stripSummary ? stripSummary.owedContactIds : undefined,
  };
  const [contacts, total] = await Promise.all([
    listContacts(supabase, tenantId, {
      ...filters,
      limit: CONTACTS_PAGE_SIZE,
      offset: (page - 1) * CONTACTS_PAGE_SIZE,
    }),
    countContacts(supabase, tenantId, filters),
  ]);
  const stripFailure = summary.ok
    ? null
    : await logPageFailure(summary.error, { tenantId, module: "contacts" });

  const failedFilter = [companies, tags].find((result) => !result.ok);
  // One failed read keeps its own small error and the rest of the page renders.
  const filtersFailure =
    companies.ok && tags.ok
      ? null
      : await logPageFailure(
          failedFilter && !failedFilter.ok ? failedFilter.error : new AppError("CRM_PAGE_LOAD_FAILED"),
          { tenantId, module: "contacts" },
        );
  const contactsFailure = contacts.ok
    ? null
    : await logPageFailure(contacts.error, { tenantId, module: "contacts" });
  const countFailure = !total.ok ? total.error : !allTotal.ok ? allTotal.error : null;
  const totalFailure =
    contacts.ok && countFailure
      ? await logPageFailure(countFailure, { tenantId, module: "contacts" })
      : null;

  return (
    <ContactsBrowser
      companies={companies.ok ? companies.data.map((company) => ({ id: company.id, name: company.name })) : []}
      tags={tags.ok ? tags.data : []}
      filtersFailure={filtersFailure}
      contactsFailure={contactsFailure}
      totalFailure={totalFailure}
      limitLine={limitLine}
      canExport={canExport}
      currency={currency}
      summary={stripSummary}
      summaryFailure={stripFailure}
      owedCompanyCount={owedCompanyCount}
      initial={{
        rows: contacts.ok ? contacts.data : [],
        total: total.ok ? total.data : 0,
        allTotal: allTotal.ok ? allTotal.data : total.ok ? total.data : 0,
        q: params.q ?? "",
        company: params.company ?? "",
        tag: params.tag ?? "",
        showDeleted,
        filter,
        page,
        sort: parseSort(params, { key: "activity", direction: "desc" }),
      }}
    />
  );
}

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError
        ? session.error
        : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "contacts" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }
  const params = await searchParams;
  const archivedHref = contactsArchivedRedirect(params);
  if (archivedHref) redirect(archivedHref);

  const [archivedCount] = await Promise.all([
    countContacts(supabase, tenant.id, { onlyArchived: true }),
    markNavLinkSeen(supabase, tenant.id, "contacts"),
  ]);
  const archivedLabel = archivedCount.ok ? `Archived (${archivedCount.data})` : "Archived";

  return (
    <>
      <PageHeader
        title="Contacts"
        description="The people you work with, and the company behind each one."
        info={<InfoPopover title={coreInfo.title} label="Contacts" body={coreInfo.body} />}
        actions={
          <>
            <Button
              variant="secondary"
              href="/contacts/archived"
              icon={<Archive className="size-4" aria-hidden />}
            >
              {archivedLabel}
            </Button>
            <Button variant="secondary" href="/contacts/import" icon={<Upload className="size-4" aria-hidden />}>
              Import people
            </Button>
            {can(role, "data.export") ? (
              <DownloadCsvButton
                kind="contacts"
                params={{
                  q: params.q,
                  filter: params.filter,
                  company: params.company,
                  tag: params.tag,
                }}
              />
            ) : null}
            <AddPersonDialog
              defaultOpen={params.new === "1"}
              closeHref={params.new === "1" ? "/contacts" : undefined}
            />
          </>
        }
      />

      <Suspense fallback={<PanelSkeleton label="Loading contacts" />}>
        <ContactsData
          tenantId={tenant.id}
          canExport={can(role, "data.export")}
          timeZone={tenant.timezone ?? "Asia/Manila"}
          currency={tenant.currency_code ?? "USD"}
          params={params}
        />
      </Suspense>
    </>
  );
}
