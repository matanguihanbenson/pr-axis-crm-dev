import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2 } from "lucide-react";
import { DataTable, parseSort, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { Card, CardBody } from "@/components/ui/Card";
import { isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listCompaniesWithCounts, type CompanyListRow } from "@/lib/db/companies";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { companyPeopleLine } from "@/lib/companies";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Companies" };

const PAGE_SIZE = 50;

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; sort?: string; dir?: string }>;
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
          className="font-semibold wrap-anywhere text-ink underline-offset-2 hover:underline"
        >
          {row.name}
        </Link>
      ),
    },
    {
      key: "people",
      header: "People",
      sortValue: (row) => row.people_count,
      render: (row) => (
        <span className={row.people_count === 0 ? "text-muted" : "text-ink"}>
          {companyPeopleLine(row.people_count)}
        </span>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      render: (row) => <span className="tabular-nums wrap-anywhere text-ink">{row.phone ?? "None"}</span>,
    },
    {
      key: "email",
      header: "Email",
      render: (row) => <span className="wrap-anywhere text-muted">{row.email ?? "None"}</span>,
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
      />

      <Card className="@container">
        <CardBody flush className="space-y-3 p-3 @sm:p-4">
          <header>
            <LiveSearchField
              param="q"
              initial={search}
              label="Search companies"
              placeholder="Company name"
              showLabel
              className="w-full max-w-md"
            />
          </header>

          {companies.ok ? (
            <>
              <DataTable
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
                  />
                }
              />
              <footer className="flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums text-muted">
                <p>
                  {companies.data.total === 0
                    ? "No companies"
                    : `Showing ${(page - 1) * PAGE_SIZE + 1} to ${Math.min(page * PAGE_SIZE, companies.data.total)} of ${companies.data.total}`}
                </p>
                <Pagination page={page} pages={pageCount} href={pageHref} label="Company pages" />
              </footer>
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
