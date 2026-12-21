import { Suspense } from "react";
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
import { PanelSkeleton } from "@/components/shared/PanelSkeleton";
import { Pagination } from "@/components/shared/Pagination";
import { AddCompanyDialog } from "@/components/client/AddCompanyDialog";
import { CompanyListMark } from "@/components/client/companies/CompanyListMark";
import { CompanyRowActions } from "@/components/client/companies/CompanyRowActions";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { can, isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { countCompanies, listCompaniesWithCounts, type CompanyListRow } from "@/lib/db/companies";
import { listFieldDefs, readFieldValuesForRecords } from "@/lib/db/custom-fields";
import { fieldsWithValues } from "@/lib/fields-words";
import { listCountLine } from "@/lib/list-count";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { companyPeopleLine } from "@/lib/companies";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Companies" };

const PAGE_SIZE = 50;

type PageParams = { q?: string; page?: string; sort?: string; dir?: string; new?: string };

async function CompaniesTable({
  tenantId,
  currency,
  search,
  page,
  params,
}: {
  tenantId: string;
  currency: string | null;
  search: string;
  page: number;
  params: PageParams;
}) {
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  }

  const [companies, allCompanies, companyFields] = await Promise.all([
    listCompaniesWithCounts(supabase, tenantId, {
      search,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
    countCompanies(supabase, tenantId),
    listFieldDefs(supabase, tenantId, "company"),
  ]);
  if (companies.ok && !allCompanies.ok) {
    await logPageFailure(allCompanies.error, { tenantId, module: "companies" });
  }
  const companyFieldValues =
    companyFields.ok && companies.ok && companies.data.rows.length
      ? await readFieldValuesForRecords(
          supabase,
          tenantId,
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
        <div className="flex min-w-0 items-center gap-2.5">
          <CompanyListMark logoUrl={row.logo_url} />
          <div className="min-w-0">
            <Link
              href={`/companies/${row.id}`}
              className="inline-flex min-h-11 max-w-full items-center text-left font-semibold wrap-anywhere text-ink hover:text-accent"
            >
              {row.name}
            </Link>
            <span className="block text-xs font-normal text-muted wrap-anywhere">
              {row.website || "No website"}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: "people",
      header: "People",
      sortValue: (row) => row.people_count,
      render: (row) => (
        <Link
          href={`/companies/${row.id}`}
          className="inline-flex min-h-11 items-center gap-1.5 tabular-nums text-ink hover:text-accent hover:underline"
        >
          <UsersRound aria-hidden className="size-4 shrink-0 text-muted" />{companyPeopleLine(row.people_count)}
        </Link>
      ),
    },
  ];

  return (
    <Card className="@container">
      <CardBody flush className="divide-y divide-hairline">
        <header className="flex flex-wrap items-end justify-between gap-3 px-4 py-3">
          <LiveSearchField
            param="q"
            initial={search}
            label="Search companies"
            placeholder="Name or website"
            showLabel
            className="w-full max-w-md"
          />
          <div className="flex flex-wrap items-center gap-2">
            {companies.ok ? (
              <p role="status" className="pb-1 text-sm font-medium tabular-nums text-ink">
                {listCountLine({
                  shown: companies.data.total,
                  total: allCompanies.ok ? allCompanies.data : companies.data.total,
                  one: "company",
                  many: "companies",
                })}
              </p>
            ) : null}
            {search ? (
              <Button size="sm" variant="secondary" href="/companies">
                Clear search
              </Button>
            ) : null}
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
                  currency={currency}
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
                  title={search ? "No companies match that search." : "No companies yet."}
                  description={
                    search
                      ? "Try another name or website, or clear the search."
                      : "Win a lead with a company, or add a company name to a person."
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
              tenantId,
              module: "companies",
            })}
          />
        )}
      </CardBody>
    </Card>
  );
}

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<PageParams>;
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

  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const search = params.q?.trim() ?? "";
  const canWrite = can(role, "contacts.write");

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
          canWrite ? (
            <AddCompanyDialog
              defaultOpen={params.new === "1"}
              closeHref={params.new === "1" ? "/companies" : undefined}
            />
          ) : undefined
        }
      />

      <Suspense fallback={<PanelSkeleton label="Loading companies" />}>
        <CompaniesTable
          tenantId={tenant.id}
          currency={tenant.currency_code ?? null}
          search={search}
          page={page}
          params={params}
        />
      </Suspense>
    </>
  );
}
