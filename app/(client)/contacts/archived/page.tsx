import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { ArchivedContactsBrowser } from "@/components/client/ArchivedContactsBrowser";
import { Button } from "@/components/ui/Button";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { parseSort } from "@/components/shared/DataTable";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { CONTACTS_PAGE_SIZE } from "@/lib/contacts-list";
import { countContacts, listContacts } from "@/lib/db/contacts";
import { listCompanies } from "@/lib/db/companies";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Archived contacts" };

type SearchParams = {
  q?: string;
  sort?: string;
  dir?: string;
  page?: string;
};

export default async function ArchivedContactsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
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
  const q = params.q ?? "";
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const visibility = { onlyArchived: true as const };
  const filters = { ...visibility, search: q || undefined };
  const [contacts, total, allTotal, companies] = await Promise.all([
    listContacts(supabase, tenant.id, {
      ...filters,
      limit: CONTACTS_PAGE_SIZE,
      offset: (page - 1) * CONTACTS_PAGE_SIZE,
    }),
    countContacts(supabase, tenant.id, filters),
    countContacts(supabase, tenant.id, visibility),
    listCompanies(supabase, tenant.id),
  ]);

  if (!contacts.ok) {
    return <PageError failure={await logPageFailure(contacts.error, { tenantId: tenant.id, module: "contacts" })} />;
  }
  if (!total.ok) {
    return <PageError failure={await logPageFailure(total.error, { tenantId: tenant.id, module: "contacts" })} />;
  }
  if (!allTotal.ok) {
    return <PageError failure={await logPageFailure(allTotal.error, { tenantId: tenant.id, module: "contacts" })} />;
  }

  return (
    <>
      <PageHeader
        title="Archived contacts"
        description="Contacts you archived. Restore one to put it back on your lists."
        actions={
          <Button
            variant="secondary"
            href="/contacts"
            icon={<ArrowLeft className="size-4" aria-hidden />}
          >
            Back to contacts
          </Button>
        }
      />
      <ArchivedContactsBrowser
        companies={companies.ok ? companies.data.map((company) => ({ id: company.id, name: company.name })) : []}
        timeZone={tenant.timezone ?? "Asia/Manila"}
        initial={{
          rows: contacts.data,
          total: total.data,
          allTotal: allTotal.data,
          q,
          page,
          sort: parseSort(params, { key: "activity", direction: "desc" }),
        }}
      />
    </>
  );
}
