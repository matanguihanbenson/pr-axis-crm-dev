import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive } from "lucide-react";
import { DataTable, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { Card, CardBody } from "@/components/ui/Card";
import { can } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import {
  archiveReasonLine,
  listArchivedDeals,
  type ArchivedDeal,
} from "@/lib/db/opportunity-archive";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Archived deals" };

const PAGE_SIZE = 50;

function roleWords(role: string): string {
  if (role === "client_admin") return "Owner";
  if (role === "client_user") return "Staff";
  return "pr-axis admin";
}

export default async function ArchivedDealsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError
        ? session.error
        : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "pipeline" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  // Only a manager reads the closed deals back.
  if (!can(role, "settings.write")) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "pipeline");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const search = params.q?.trim() ?? "";
  const archived = await listArchivedDeals(supabase, tenant.id, {
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
    search,
  });

  const pageCount = archived.ok ? Math.max(1, Math.ceil(archived.data.total / PAGE_SIZE)) : 1;
  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    if (search) query.set("q", search);
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/pipeline/archive?${text}` : "/pipeline/archive";
  };

  const columns: Column<ArchivedDeal>[] = [
    {
      key: "title",
      header: "Deal",
      render: (row) => <span className="font-medium text-ink">{row.title}</span>,
    },
    {
      key: "person",
      header: "Person",
      render: (row) =>
        row.contact_name ? (
          <Link
            href={`/contacts/${row.contact_id}`}
            className="text-muted underline-offset-2 hover:underline"
          >
            {row.contact_name}
          </Link>
        ) : (
          <span className="text-muted">No person</span>
        ),
    },
    {
      key: "stage",
      header: "Stage",
      render: (row) => <span className="text-muted">{row.stage_name ?? "None"}</span>,
    },
    {
      key: "why",
      header: "Why it left",
      render: (row) => <span className="text-muted">{archiveReasonLine(row.contact_lifecycle)}</span>,
    },
    {
      key: "value",
      header: "Value",
      render: (row) => (
        <span className="text-muted">
          {row.value_amount == null
            ? "None"
            : `${row.value_currency_code ?? ""} ${row.value_amount}`.trim()}
        </span>
      ),
    },
    {
      key: "archived",
      header: "Archived",
      render: (row) => (
        <span className="text-muted">
          {formatDate(row.archived_at, tenant.timezone ?? "UTC")}
          {row.archived_by_role ? `, by the ${roleWords(row.archived_by_role)}` : ""}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Archived deals"
        backHref="/pipeline"
        breadcrumbs={[{ label: "Pipeline", href: "/pipeline" }, { label: "Archived deals" }]}
        description="Deals that left the board, kept with the reason and the time."
      />

      <Card className="mb-4">
        <CardBody className="flex flex-wrap items-end gap-3 p-4">
          <LiveSearchField
            param="q"
            initial={search}
            label="Search archived deals"
            placeholder="Deal or person"
            showLabel
            className="min-w-40 flex-1"
          />
        </CardBody>
      </Card>

      {archived.ok ? (
        <>
          <DataTable
            columns={columns}
            rows={archived.data.rows}
            getRowKey={(row) => row.id}
            empty={
              <EmptyState
                headingLevel={2}
                icon={Archive}
                title={search ? "No archived deal matches that search" : "No archived deals yet"}
                description={
                  search
                    ? "No archived deal matches that search. Try another deal or person."
                    : "A deal appears here when its lead is won, lost or set later, or when its pipeline is deleted."
                }
              />
            }
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
            <p>
              {archived.data.total === 0
                ? "No archived deals"
                : `Showing ${(page - 1) * PAGE_SIZE + 1} to ${Math.min(page * PAGE_SIZE, archived.data.total)} of ${archived.data.total}`}
            </p>
            <Pagination page={page} pages={pageCount} href={pageHref} label="Archived deal pages" />
          </div>
        </>
      ) : (
        <PanelError
          failure={await logPageFailure(archived.error, {
            tenantId: tenant.id,
            module: "pipeline",
          })}
        />
      )}
    </>
  );
}
