import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FolderKanban } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageError, PanelError } from "@/components/shared/PageError";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { DataTable } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { ProjectDialog } from "@/components/client/projects/ProjectDialog";
import { ProjectHoursCell } from "@/components/client/projects/ProjectHoursCell";
import { ProjectRowActions } from "@/components/client/projects/ProjectRowActions";
import { ProjectStageSelect } from "@/components/client/projects/ProjectStageSelect";
import { dateInZone } from "@/lib/booking";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledFeatureKeys } from "@/lib/auth/session";
import {
  listProjectsPage,
  PROJECT_PAGE_SIZE,
  type Project,
} from "@/lib/db/projects";
import { getProjectTimeTotals } from "@/lib/db/time-entries";
import { featureKey } from "@/lib/modules";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import {
  PROJECT_STAGES,
  PROJECTS_EMPTY,
  projectListAllowed,
  projectStageFilterItems,
  projectStageLabel,
  projectStageTone,
  type ProjectStage,
} from "@/lib/projects";
import { getServerSupabase } from "@/lib/supabase/server";
import { weekStartDate } from "@/lib/time-entries";
import { formatDate } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

export const metadata: Metadata = { title: "Projects" };

const views = ["all", ...PROJECT_STAGES] as const;

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string; page?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "projects" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  // Projects follows Visits: both client roles read the list, and any other
  // role gets the not-found page.
  if (!projectListAllowed(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "projects");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "projects",
        })}
      />
    );
  }

  const params = await searchParams;
  const stage = z.enum(views).catch("all").parse(params.stage);
  const page = z.coerce.number().int().positive().max(1_000_000).catch(1).parse(params.page);
  const stageFilter = stage === "all" ? null : (stage as ProjectStage);

  const projects = await listProjectsPage(supabase, tenant.id, {
    stage: stageFilter,
    page,
  });
  if (!projects.ok) {
    return (
      <PanelError
        failure={await logPageFailure(projects.error, { tenantId: tenant.id, module: "projects" })}
      />
    );
  }

  const { rows, total, counts, page: currentPage, pageCount } = projects.data;
  const href = (index: number) => {
    const query = new URLSearchParams();
    if (stage !== "all") query.set("stage", stage);
    if (index > 1) query.set("page", String(index));
    const text = query.toString();
    return text ? `/projects?${text}` : "/projects";
  };
  if (currentPage > 1 && currentPage > pageCount) redirect(href(pageCount));

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = dateInZone(new Date(), timeZone);
  const currency = tenant.currency_code ?? null;
  const showHours = (await getEnabledFeatureKeys(tenant.id)).includes(
    featureKey("core_crm", "projects"),
  );
  const hoursResult = showHours && rows.length > 0
    ? await getProjectTimeTotals(supabase, tenant.id, {
        projectIds: rows.map((project) => project.id),
        weekStart: weekStartDate(today),
        today,
      })
    : null;
  if (hoursResult && !hoursResult.ok) {
    return (
      <PanelError
        failure={await logPageFailure(hoursResult.error, {
          tenantId: tenant.id,
          module: "projects",
        })}
      />
    );
  }
  const hoursByProject = hoursResult && hoursResult.ok ? hoursResult.data : {};

  const columns = [
    {
      key: "name",
      header: "Project",
      render: (project: Project) => (
        <span className="font-medium text-ink">{project.name}</span>
      ),
    },
    {
      key: "company",
      header: "Company",
      render: (project: Project) => (
        <span className="text-muted">{project.companyName ?? "No company"}</span>
      ),
    },
    {
      key: "contact",
      header: "Person",
      render: (project: Project) => (
        <span className="text-muted">{project.contactName ?? "No person"}</span>
      ),
    },
    {
      key: "stage",
      header: "Stage",
      render: (project: Project) => (
        <ProjectStageSelect
          projectId={project.id}
          name={project.name}
          stage={project.stage}
          hideLabel
        />
      ),
    },
    {
      key: "value",
      header: "Value",
      render: (project: Project) => (
        <span className="tabular-nums text-muted">
          {project.valueCents == null ? "No value" : formatMoney(project.valueCents / 100, currency ?? "USD")}
        </span>
      ),
    },
    ...(showHours
      ? [
          {
            key: "hours",
            header: "Hours",
            render: (project: Project) => (
              <ProjectHoursCell totals={hoursByProject[project.id]} />
            ),
          },
        ]
      : []),
    {
      key: "start",
      header: "Start",
      render: (project: Project) => (
        <span className="tabular-nums text-muted">
          {project.startDate ? formatDate(project.startDate, timeZone) : "No start date"}
        </span>
      ),
    },
    {
      key: "due",
      header: "Due",
      render: (project: Project) => (
        <span className="tabular-nums text-muted">
          {project.dueDate ? formatDate(project.dueDate, timeZone) : "No due date"}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Projects"
        description="The work that runs for a while, with its stage and due date."
        actions={
          <ProjectDialog
            currency={currency}
            triggerLabel="Add project"
            triggerVariant="primary"
            triggerSize="sm"
          />
        }
      />
      <Card>
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 max-sm:[&>nav]:grid max-sm:[&>nav]:w-full max-sm:[&>nav]:grid-cols-3">
          <ViewSwitcher label="Project stage" items={projectStageFilterItems(counts, stage)} />
          <p className="text-xs tabular-nums text-muted">
            {total} {total === 1 ? "project" : "projects"}
          </p>
        </header>
        <CardBody flush className="border-t border-hairline">
          {rows.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              headingLevel={2}
              title={stage === "all" ? PROJECTS_EMPTY.title : PROJECTS_EMPTY.filteredTitle}
              description={stage === "all" ? PROJECTS_EMPTY.list : PROJECTS_EMPTY.filtered}
              action={
                stage === "all" ? (
                  <ProjectDialog
                    currency={currency}
                    triggerLabel="Add project"
                    triggerVariant="primary"
                    triggerSize="sm"
                  />
                ) : (
                  <Button href="/projects">All projects</Button>
                )
              }
            />
          ) : (
            <DataTable
              embedded
              rowHref={(project) => `/projects/${project.id}`}
              rowLabel={(project) => project.name}
              rows={rows}
              getRowKey={(project) => project.id}
              actions={(project) => <ProjectRowActions project={project} currency={currency} />}
              columns={columns}
            />
          )}
        </CardBody>
      </Card>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
        <p>
          {total === 0
            ? "No projects"
            : `Showing ${(currentPage - 1) * PROJECT_PAGE_SIZE + 1} to ${Math.min(currentPage * PROJECT_PAGE_SIZE, total)} of ${total}`}
        </p>
        <Pagination page={currentPage} pages={pageCount} href={href} label="Project pages" />
      </div>
    </>
  );
}
