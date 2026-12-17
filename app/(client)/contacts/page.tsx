import type { Metadata } from "next";
import { Upload } from "lucide-react";
import { AddPersonDialog } from "@/components/client/AddPersonDialog";
import { ContactsBrowser } from "@/components/client/ContactsBrowser";
import { Button } from "@/components/ui/Button";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { parseSort } from "@/components/shared/DataTable";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { CONTACTS_PAGE_SIZE } from "@/lib/contacts-list";
import { countContacts, listContacts, listContactTags } from "@/lib/db/contacts";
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
  archived?: string;
  sort?: string;
  dir?: string;
  page?: string;
  new?: string;
};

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
  await markNavLinkSeen(supabase, tenant.id, "contacts");

  const params = await searchParams;
  const tenantId = tenant.id;
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const showDeleted = params.deleted === "on";
  const showArchived = params.archived === "on";
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const filters = {
    search: params.q,
    lifecycle: "won" as const,
    companyId: params.company,
    tag: params.tag,
    includeDeleted: showDeleted,
    includeArchived: showArchived,
  };

  const [contacts, total, companies, tags, limitLine] = await Promise.all([
    listContacts(supabase, tenantId, {
      ...filters,
      limit: CONTACTS_PAGE_SIZE,
      offset: (page - 1) * CONTACTS_PAGE_SIZE,
    }),
    countContacts(supabase, tenantId, filters),
    listCompanies(supabase, tenantId),
    listContactTags(supabase, tenantId),
    readPlanLimitLine(supabase, tenantId, "contacts"),
  ]);

  const failedFilter = [companies, tags].find((result) => !result.ok);
  // One failed read keeps its own small error and the rest of the page renders.
  const filtersFailure =
    companies.ok && tags.ok
      ? null
      : await logPageFailure(
          failedFilter && !failedFilter.ok ? failedFilter.error : new AppError("CRM_PAGE_LOAD_FAILED"),
          { tenantId: tenant.id, module: "contacts" },
        );
  const contactsFailure = contacts.ok
    ? null
    : await logPageFailure(contacts.error, { tenantId: tenant.id, module: "contacts" });
  const totalFailure =
    contacts.ok && !total.ok
      ? await logPageFailure(total.error, { tenantId: tenant.id, module: "contacts" })
      : null;

  return (
    <>
      <PageHeader
        title="Contacts"
        description="The people you work with, and the company behind each one."
        info={<InfoPopover title={coreInfo.title} label="Contacts" body={coreInfo.body} />}
        actions={
          <>
            <Button variant="secondary" href="/contacts/import" icon={<Upload className="size-4" aria-hidden />}>
              Import people
            </Button>
            <AddPersonDialog
              defaultOpen={params.new === "1"}
              closeHref={params.new === "1" ? "/contacts" : undefined}
            />
          </>
        }
      />

      <ContactsBrowser
        companies={companies.ok ? companies.data.map((company) => ({ id: company.id, name: company.name })) : []}
        tags={tags.ok ? tags.data : []}
        filtersFailure={filtersFailure}
        contactsFailure={contactsFailure}
        totalFailure={totalFailure}
        timeZone={timeZone}
        limitLine={limitLine}
        initial={{
          rows: contacts.ok ? contacts.data : [],
          total: total.ok ? total.data : 0,
          q: params.q ?? "",
          company: params.company ?? "",
          tag: params.tag ?? "",
          showDeleted,
          showArchived,
          page,
          sort: parseSort(params, { key: "activity", direction: "desc" }),
        }}
      />
    </>
  );
}
