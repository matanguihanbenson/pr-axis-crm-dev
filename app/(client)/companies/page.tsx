import { Avatar } from "@astryxdesign/core/Avatar";
import { ContactMethods } from "@/components/shared/ContactMethods";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, UsersRound } from "lucide-react";
import { DataTable, parseSort, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { AddCompanyDialog } from "@/components/client/AddCompanyDialog";
import { CompanyRowActions } from "@/components/client/companies/CompanyRowActions";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { can, isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listCompaniesWithCounts, type CompanyListRow } from "@/lib/db/companies";
import { listFieldDefs, readFieldValuesForRecords } from "@/lib/db/custom-fields";
import { fieldsWithValues } from "@/lib/fields-words";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { companyPeopleLine } from "@/lib/companies";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Companies" };

const PAGE_SIZE = 50;

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; sort?: string; dir?: string; new?: string }>;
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

  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const search = params.q?.trim() ?? "";

  const companies = await listCompaniesWithCounts(supabase, tenant.id, {
    search,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const companyFields = await listFieldDefs(supabase, tenant.id, "company");
  const companyFieldValues =
    companyFields.ok && companies.ok && companies.data.rows.length
      ? await readFieldValuesForRecords(
          supabase,
          tenant.id,
          companyFields.data.active.map((field) => field.id),
          companies.data.rows.map((row) => row.id),
        )
      : null;

  const pageCount = companies.ok ? Math.max(1, Math.ceil(companies.data.total / PAGE_SIZE)) : 1;
  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    if (search) query.set("q", search);
    if (params.sort) query.set("sort", params.sort);
    if (params.dir) query.set("dir", params.dir);
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/companies?${text}` : "/companies";
  };

  const columns: Column<CompanyListRow>[] = [
    {
      key: "name",
      header: "Company",
      sortValue: (row) => row.name.toLowerCase(),
      render: (row) => (
        <Link
          href={`/companies/${row.id}`}
          className="inline-flex max-w-full items-center gap-2.5 text-left font-semibold wrap-anywhere text-ink hover:text-accent"
        >
          <Avatar name={row.name} alt="" tooltip={false} size="sm" />
          <span className="min-w-0">
            {row.name}
            {row.website && <small className="block text-xs font-normal text-muted">{row.website}</small>}
          </span>
        </Link>
      ),
    },
    {
      key: "people",
      header: "People",
      sortValue: (row) => row.people_count,
      render: (row) => (
        <Link href={`/companies/${row.id}`} className="inline-flex items-center gap-1.5 tabular-nums text-ink hover:text-accent hover:underline">
          <UsersRound aria-hidden className="size-4 shrink-0 text-muted" />{companyPeopleLine(row.people_count)}
        </Link>
      ),
    },
    {
      key: "contact",
      header: "Phone and email",
      render: (row) => <ContactMethods phone={row.phone} email={row.email} />,
    },
  ];

  return (
    <>
      <PageHeader
        title="Companies"
        description="The businesses behind your people."
        info={
          <InfoPopover
            title="Companies"
            label="Companies"
            body="A company holds the people who work at one business. A lead or a person with a company name appears here."
          />
        }
        actions={
          can(role, "contacts.write") ? (
            <AddCompanyDialog
              defaultOpen={params.new === "1"}
              closeHref={params.new === "1" ? "/companies" : undefined}
            />
          ) : undefined
        }
      />

      <Card className="@container">
        <CardBody flush className="divide-y divide-hairline">
          <header className="flex flex-wrap items-end justify-between gap-3 px-4 py-3">
            <LiveSearchField
              param="q"
              initial={search}
              label="Search companies"
              placeholder="Company name"
              showLabel
              className="w-full max-w-md"
            />
            <div className="flex flex-wrap items-center gap-2">
              {companies.ok && <p className="pb-1 text-xs tabular-nums text-muted">{companies.data.total} {companies.data.total === 1 ? "company" : "companies"}</p>}
              <DownloadCsvButton
                kind="companies"
                params={{ q: search, sort: params.sort, dir: params.dir }}
              />
            </div>
          </header>

          {companies.ok ? (
            <>
              <DataTable
              embedded
              rowHref={(row) => `/companies/${row.id}`}
                actions={(row) => (
                  <CompanyRowActions
                    company={row}
                    fields={
                      companyFields.ok
                        ? fieldsWithValues(
                            companyFields.data.active,
                            companyFieldValues?.ok ? companyFieldValues.data[row.id] : undefined,
                          )
                        : undefined
                    }
                    currency={tenant.currency_code ?? null}
                  />
                )}
                columns={columns}
                rows={companies.data.rows}
                getRowKey={(row) => row.id}
                sort={parseSort(params, { key: "name", direction: "asc" })}
                sortBasePath="/companies"
                sortParams={{ q: params.q, page: params.page }}
                empty={
                  <EmptyState
                    headingLevel={2}
                    icon={Building2}
                    title={search ? "No company matches that search" : "No companies yet"}
                    description={
                      search
                        ? "No company matches that search. Try another name."
                        : "No companies yet. Win a lead with a company, or add a company name to a person."
                    }
                    action={
                      search ? (
                        <Button size="sm" variant="secondary" href="/companies">
                          Clear search
                        </Button>
                      ) : (
                        <Button size="sm" variant="secondary" href="/leads?tab=found">
                          Find clients
                        </Button>
                      )
                    }
                  />
                }
              />
              {pageCount > 1 && <footer className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs tabular-nums text-muted">
                <p>
                  {companies.data.total === 0
                    ? "No companies"
                    : `Showing ${(page - 1) * PAGE_SIZE + 1} to ${Math.min(page * PAGE_SIZE, companies.data.total)} of ${companies.data.total}`}
                </p>
                <Pagination page={page} pages={pageCount} href={pageHref} label="Company pages" />
              </footer>}
            </>
          ) : (
            <PanelError
              failure={await logPageFailure(companies.error, {
                tenantId: tenant.id,
                module: "companies",
              })}
            />
          )}
        </CardBody>
      </Card>
    </>
  );
}
