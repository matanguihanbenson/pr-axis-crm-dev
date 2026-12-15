import { Avatar } from "@astryxdesign/core/Avatar";
import { ContactMethods } from "@/components/shared/ContactMethods";
import type { Metadata } from "next";
import Link from "next/link";
import { ArchiveRestore, Upload, Users } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { AddPersonDialog } from "@/components/client/AddPersonDialog";
import { ContactFilters } from "@/components/client/ContactFilters";
import { DataTable, parseSort, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageError, PanelError } from "@/components/shared/PageError";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { RowActions } from "@/components/shared/RowActions";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { countContacts, listContacts, listContactTags } from "@/lib/db/contacts";
import { listCompanies } from "@/lib/db/companies";
import { markNavLinkSeen } from "@/lib/db/nav-seen";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import type { Contact } from "@/lib/db/types";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate, formatRelative, sourceLabel } from "@/lib/utils/format";
import { info as coreInfo } from "@/features/core_crm/info";

export const metadata: Metadata = { title: "Contacts" };

type SearchParams = {
  q?: string;
  company?: string;
  tag?: string;
  deleted?: string;
  sort?: string;
  dir?: string;
  page?: string;
};

const PAGE_SIZE = 50;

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
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const filters = {
    search: params.q,
    lifecycle: "won" as const,
    companyId: params.company,
    tag: params.tag,
    includeDeleted: showDeleted,
  };

  const [contacts, total, companies, tags] = await Promise.all([
    listContacts(supabase, tenantId, {
      ...filters,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
    countContacts(supabase, tenantId, filters),
    listCompanies(supabase, tenantId),
    listContactTags(supabase, tenantId),
  ]);

  const failedFilter = [companies, tags].find((result) => !result.ok);
  // One failed read keeps its own small error and the rest of the page renders.
  const filtersPanel =
    companies.ok && tags.ok ? (
      <ContactFilters
        companies={companies.data.map((company) => ({ id: company.id, name: company.name }))}
        tags={tags.data}
        initial={{
          q: params.q ?? "",
          company: params.company ?? "",
          tag: params.tag ?? "",
          showDeleted,
        }}
      />
    ) : (
      <PanelError
        failure={await logPageFailure(failedFilter && !failedFilter.ok ? failedFilter.error : new AppError("CRM_PAGE_LOAD_FAILED"), {
          tenantId: tenant.id,
          module: "contacts",
        })}
      />
    );

  const companyNames = new Map(
    companies.ok ? companies.data.map((company) => [company.id, company.name]) : [],
  );

  const filtering = Boolean(params.q || params.company || params.tag);
  const pageCount = total.ok ? Math.max(1, Math.ceil(total.data / PAGE_SIZE)) : 1;
  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) {
      if (name === "page" || value === undefined) continue;
      if (Array.isArray(value)) {
        for (const entry of value) query.append(name, entry);
      } else {
        query.set(name, value);
      }
    }
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/contacts?${text}` : "/contacts";
  };

  const columns: Column<Contact>[] = [
    {
      key: "name",
      header: "Name",
      sortValue: (row) => row.name.toLowerCase(),
      render: (row) => (
        <Link
          href={`/contacts/${row.id}`}
          className="inline-flex max-w-full items-center gap-2.5 text-left font-semibold wrap-anywhere text-ink hover:text-accent"
        >
          <Avatar name={row.name} alt="" tooltip={false} size="sm" />
          <span className="min-w-0">
            {row.name}
            <small className="block text-xs font-normal text-muted">{sourceLabel(row.source)}</small>
          </span>
          {row.deleted_at ? (
            <span className="ml-2 align-middle">
              <Badge tone="warn">Deleted</Badge>
            </span>
          ) : null}
        </Link>
      ),
    },
    {
      key: "company",
      header: "Company",
      sortValue: (row) =>
        (row.company_id ? companyNames.get(row.company_id) ?? "" : "").toLowerCase(),
      render: (row) => (
        row.company_id && companyNames.has(row.company_id) ? (
          <Link className="text-accent hover:underline" href={`/companies/${row.company_id}`}>
            {companyNames.get(row.company_id)}
          </Link>
        ) : <span className="text-muted">No company</span>
      ),
    },
    {
      key: "contact",
      header: "Phone and email",
      render: (row) => <ContactMethods phone={row.phone} email={row.email} />,
    },
    {
      key: "activity",
      header: "Last activity",
      sortValue: (row) => row.last_activity_at ?? "",
      render: (row) => (
        <span className="text-muted">{formatRelative(row.last_activity_at)}</span>
      ),
    },
    {
      key: "since",
      header: "Contact since",
      sortValue: (row) => row.won_at ?? "",
      render: (row) => <span className="text-muted">{formatDate(row.won_at, timeZone)}</span>,
    },
  ];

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
            <AddPersonDialog />
          </>
        }
      />

      <Card className="@container">
        <CardBody flush className="divide-y divide-hairline">
          <header className="px-4 py-3">{filtersPanel}</header>

          {contacts.ok ? (
            <DataTable
              embedded
              rowHref={(row) => `/contacts/${row.id}`}
              actions={(row) => (
                <RowActions
                  name={row.name}
                  items={[
                    { label: "Open contact", icon: "view", href: `/contacts/${row.id}` },
                    row.company_id && companyNames.has(row.company_id)
                      ? { label: "Open company", icon: "company", href: `/companies/${row.company_id}` }
                      : null,
                    row.phone ? { label: "Call contact", icon: "phone", href: `tel:${row.phone}` } : null,
                    row.email ? { label: "Email contact", icon: "mail", href: `mailto:${row.email}` } : null,
                  ]}
                />
              )}
              columns={columns}
              rows={contacts.data}
              getRowKey={(row) => row.id}
              sort={parseSort(params, { key: "activity", direction: "desc" })}
              sortBasePath="/contacts"
              sortParams={params}
              empty={
                <EmptyState
                  headingLevel={2}
                  icon={showDeleted ? ArchiveRestore : Users}
                  title={filtering ? "No matching contacts" : showDeleted ? "No deleted contacts" : "No contacts yet"}
                  description={
                    filtering ? "Try another search or clear the filters." : showDeleted
                      ? "Deleted contacts stay here for 30 days and can be restored from their record."
                      : "Win a lead on the Pipeline page, and the person appears here."
                  }
                  action={
                    filtering ? <Button href="/contacts">Clear filters</Button> : showDeleted ? undefined : (
                      <Button href="/pipeline">Go to the Pipeline</Button>
                    )
                  }
                />
              }
            />
          ) : (
            <PanelError
              failure={await logPageFailure(contacts.error, {
                tenantId: tenant.id,
                module: "contacts",
              })}
            />
          )}

          {contacts.ok && (!total.ok || total.data > 0) ? (
            <footer className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs tabular-nums text-muted">
              {total.ok ? (
                <>
                  <p>
                    {`Showing ${(page - 1) * PAGE_SIZE + 1} to ${Math.min(page * PAGE_SIZE, total.data)} of ${total.data}`}
                  </p>
                  <Pagination page={page} pages={pageCount} href={pageHref} />
                </>
              ) : (
                <PanelError
                  failure={await logPageFailure(total.error, {
                    tenantId: tenant.id,
                    module: "contacts",
                  })}
                />
              )}
            </footer>
          ) : null}

          {showDeleted && contacts.ok && contacts.data.length > 0 ? (
            <p className="text-xs text-muted">
              Open a deleted contact to restore it. Deleted contacts keep their history.
            </p>
          ) : null}
        </CardBody>
      </Card>
    </>
  );
}
