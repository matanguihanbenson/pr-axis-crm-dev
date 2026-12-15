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
import { RowActions } from "@/components/shared/RowActions";
import { Card, CardBody } from "@/components/ui/Card";
import { can } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledFeatureKeys } from "@/lib/auth/session";
import { listContactNames } from "@/lib/db/contacts";
import { listContactCompanies } from "@/lib/db/projects";
import { ProjectDialog } from "@/components/client/projects/ProjectDialog";
import { projectPrefillFromDeal } from "@/lib/projects";
import {
  archivePerson,
  archiveReasonLine,
  listArchivedDeals,
} from "@/lib/db/opportunity-archive";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { featureKey } from "@/lib/modules";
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

  // One read beside the archive read: a person the purge removed keeps their
  // name in the row, and must not become a link to a page that is gone.
  const deals = archived.ok ? archived.data.rows : [];
  const liveContacts = await listContactNames(supabase, tenant.id, deals.map((row) => row.contact_id));
  const liveIds = liveContacts.ok ? new Set(liveContacts.data.map((row) => row.id)) : null;
  const features = await getEnabledFeatureKeys(tenant.id);
  const hasContacts = features.includes(featureKey("core_crm", "contacts"));
  const projectsOn = features.includes(featureKey("core_crm", "projects"));
  const contactCompanies = projectsOn && deals.length
    ? await listContactCompanies(supabase, tenant.id, deals.map((row) => row.contact_id))
    : null;
  const companies = contactCompanies?.ok ? contactCompanies.data : {};
  const rows = deals.map((row) => {
    const person = archivePerson(row, liveIds);
    return { ...row, person: hasContacts ? person : { ...person, href: null } };
  });

  const pageCount = archived.ok ? Math.max(1, Math.ceil(archived.data.total / PAGE_SIZE)) : 1;
  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    if (search) query.set("q", search);
    if (target > 1) query.set("page", String(target));
    const text = query.toString();
    return text ? `/pipeline/archive?${text}` : "/pipeline/archive";
  };

  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: "title",
      header: "Deal",
      render: (row) => <span className="font-medium text-ink">{row.title}</span>,
    },
    {
      key: "person",
      header: "Person",
      render: ({ person }) => (
          <div>
            {person.href ? (
              <Link href={person.href} className="text-muted underline-offset-2 hover:underline">
                {person.name}
              </Link>
            ) : (
              <span className="text-muted">{person.name}</span>
            )}
            {person.note ? <span className="block text-xs text-muted">{person.note}</span> : null}
          </div>
      ),
    },
    {
      key: "stage",
      header: "Stage",
      render: (row) => <span className="text-muted">{row.stage_name ?? "Not recorded"}</span>,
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
            ? "Not recorded"
            : `${row.value_currency_code ?? ""} ${row.value_amount}`.trim() || "Not recorded"}
        </span>
      ),
    },
    {
      key: "archived",
      header: "Archived",
      render: (row) => (
        <span className="text-muted">
          {row.archived_at ? formatDate(row.archived_at, tenant.timezone ?? "UTC") : "Not recorded"}
          <span className="block text-xs">
            {row.archived_by_role ? `Removed by the ${roleWords(row.archived_by_role)}` : "Removed by: Not recorded"}
          </span>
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
            rows={rows}
            getRowKey={(row) => row.id}
            actions={(row) => (
              <RowActions
                name={row.title}
                items={[
                  row.contact_lifecycle === "won" && projectsOn
                    ? {
                        label: "Start a project",
                        icon: "view",
                        control: (
                          <ProjectDialog
                            defaults={projectPrefillFromDeal(row, companies[row.contact_id] ?? null)}
                            currency={tenant.currency_code ?? null}
                            triggerLabel="Start a project"
                            triggerVariant="secondary"
                            triggerSize="sm"
                          />
                        ),
                      }
                    : null,
                  row.person.href ? { label: "Open contact", icon: "user", href: row.person.href } : null,
                  { label: "Copy deal title", icon: "copy", copyText: row.title },
                ]}
              />
            )}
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
