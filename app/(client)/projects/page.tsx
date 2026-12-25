import type { Metadata } from "next";
import Link from "next/link";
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
import { ProjectListSummary } from "@/components/client/projects/ProjectListSummary";
import { ProjectRowActions } from "@/components/client/projects/ProjectRowActions";
import { ProjectRowLine } from "@/components/client/projects/ProjectRowLine";
import { ProjectStageSelect } from "@/components/client/projects/ProjectStageSelect";
import { dateInZone } from "@/lib/booking";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import {
  getClientSession,
  getEnabledFeatureKeys,
  getEnabledModuleIds,
} from "@/lib/auth/session";
import {
  getProjectJobProfits,
  listProjectOverEstimateIds,
  listProjectStripBase,
  listProjectsPage,
  PROJECT_PAGE_SIZE,
  type Project,
} from "@/lib/db/projects";
import { getReportTime } from "@/lib/db/reports-time";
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
import {
  isProjectStripFilter,
  projectInMonth,
  projectListHref,
  projectMonthProfitCents,
  projectRowFacts,
  projectStripEmptyLine,
  projectStripLabel,
  projectStripSummary,
  type ProjectStripFilter,
} from "@/lib/project-list";
import { reportTimeRange } from "@/lib/report-time";
import { getServerSupabase } from "@/lib/supabase/server";
import { weekStartDate } from "@/lib/time-entries";
import { formatDate } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

export const metadata: Metadata = { title: "Projects" };

const views = ["all", ...PROJECT_STAGES] as const;

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string; page?: string; filter?: string; q?: string }>;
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
  const filter: ProjectStripFilter | null = isProjectStripFilter(params.filter)
    ? params.filter
    : null;
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const stageFilter = stage === "all" ? null : (stage as ProjectStage);

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = dateInZone(new Date(), timeZone);
  const currency = tenant.currency_code ?? null;

  const projects = await listProjectsPage(supabase, tenant.id, {
    stage: stageFilter,
    page,
    filter,
    search,
    today,
    weekStart: weekStartDate(today),
  });
  if (!projects.ok) {
    return (
      <PanelError
        failure={await logPageFailure(projects.error, { tenantId: tenant.id, module: "projects" })}
      />
    );
  }

  const { rows, total, counts, page: currentPage, pageCount } = projects.data;
  const href = (index: number) =>
    projectListHref({ filter, stage, page: index, search });
  if (currentPage > 1 && currentPage > pageCount) redirect(href(pageCount));

  const [features, enabledModuleIds] = await Promise.all([
    getEnabledFeatureKeys(tenant.id),
    getEnabledModuleIds(tenant.id),
  ]);
  const showHours = features.includes(featureKey("core_crm", "projects"));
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

  const [weekReport, overIds, stripBase] = await Promise.all([
    getReportTime(supabase, { range: reportTimeRange("this_week", today) }),
    listProjectOverEstimateIds(supabase, tenant.id),
    listProjectStripBase(supabase, tenant.id),
  ]);
  if (!weekReport.ok) {
    return (
      <PanelError
        failure={await logPageFailure(weekReport.error, { tenantId: tenant.id, module: "projects" })}
      />
    );
  }
  if (!overIds.ok) {
    return (
      <PanelError
        failure={await logPageFailure(overIds.error, { tenantId: tenant.id, module: "projects" })}
      />
    );
  }
  if (!stripBase.ok) {
    return (
      <PanelError
        failure={await logPageFailure(stripBase.error, { tenantId: tenant.id, module: "projects" })}
      />
    );
  }

  const monthProjects = stripBase.data.filter((project) => projectInMonth(project.startDate, today));
  const profitTargets = new Map<string, { id: string; companyId: string | null; contactId: string | null }>();
  for (const project of monthProjects) {
    profitTargets.set(project.id, {
      id: project.id,
      companyId: project.companyId,
      contactId: project.contactId,
    });
  }
  for (const project of rows) {
    if (!profitTargets.has(project.id)) {
      profitTargets.set(project.id, {
        id: project.id,
        companyId: project.companyId,
        contactId: project.contactId,
      });
    }
  }
  const includeCosts =
    enabledModuleIds.includes("expenses") || features.includes(featureKey("core_crm", "quotes"));
  const profitsResult = await getProjectJobProfits(
    supabase,
    tenant.id,
    [...profitTargets.values()],
    { today, currency, includeCosts },
  );
  if (!profitsResult.ok) {
    return (
      <PanelError
        failure={await logPageFailure(profitsResult.error, {
          tenantId: tenant.id,
          module: "projects",
        })}
      />
    );
  }
  const profits = profitsResult.data;
  const summary = projectStripSummary({
    activeCount: counts.in_progress,
    weekMinutes: weekReport.data.totalMinutes,
    weekPeopleCount: weekReport.data.peopleCount,
    monthProfitCents: projectMonthProfitCents(
      monthProjects.map((project) => ({
        startDate: project.startDate,
        leftCents: profits[project.id]?.leftCents ?? 0,
      })),
      today,
    ),
    overEstimateCount: overIds.data.length,
  });
  const stripLabel = filter ? projectStripLabel(filter) : null;
  const stripEmpty = filter ? projectStripEmptyLine(filter) : null;
  const clearHref = projectListHref({ stage: stage === "all" ? undefined : stage });

  const columns = [
    {
      key: "name",
      header: "Project",
      render: (project: Project) => (
        <span className="min-w-0">
          <span className="block font-medium text-ink">{project.name}</span>
          <ProjectRowLine
            facts={projectRowFacts({
              totalMinutes: hoursByProject[project.id]?.totalMinutes ?? 0,
              estimatedMinutes: project.estimatedMinutes,
              profit: profits[project.id] ?? null,
              currency,
            })}
          />
        </span>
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
      <div className="mb-4 space-y-2">
        <ProjectListSummary summary={summary} currency={currency} activeFilter={filter} />
        {search ? (
          <p
            role="status"
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink"
          >
            <span>
              Showing matches for <span className="font-semibold">{search}</span>
            </span>
            <Link
              href={projectListHref({ filter, stage })}
              className="inline-flex min-h-11 items-center px-1 text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              clear the search
            </Link>
          </p>
        ) : null}
        {filter && stripLabel ? (
          <p
            role="status"
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink"
          >
            <span>
              Showing: <span className="font-semibold">{stripLabel}</span>
            </span>
            <span className="text-muted">Press the filter again to clear it, or</span>
            <Link
              href={clearHref}
              className="inline-flex min-h-11 items-center px-1 text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              clear the filter
            </Link>
          </p>
        ) : null}
      </div>
      <Card>
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 max-sm:[&>nav]:grid max-sm:[&>nav]:w-full max-sm:[&>nav]:grid-cols-3">
          <ViewSwitcher label="Project stage" items={projectStageFilterItems(counts, stage)} />
          <p className="text-xs tabular-nums text-muted">
            {total} {total === 1 ? "project" : "projects"}
          </p>
        </header>
        <CardBody flush className="border-t border-hairline">
          {rows.length === 0 ? (
            stripEmpty ? (
              <p className="p-4 text-sm text-muted">{stripEmpty}</p>
            ) : search ? (
              <p className="p-4 text-sm text-muted">
                No project matches that search. Try a project name, or clear the search.
              </p>
            ) : (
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
            )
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
