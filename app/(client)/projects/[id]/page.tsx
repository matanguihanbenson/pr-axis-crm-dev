import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, ListChecks } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageError, PanelError } from "@/components/shared/PageError";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ProjectDialog } from "@/components/client/projects/ProjectDialog";
import { ProjectNotesForm } from "@/components/client/projects/ProjectNotesForm";
import { ProjectStageSelect } from "@/components/client/projects/ProjectStageSelect";
import { ProjectHeaderCard } from "@/components/client/projects/ProjectHeaderCard";
import { ProjectDocumentsCard } from "@/components/client/projects/ProjectDocumentsCard";
import { ProjectMoneyCard } from "@/components/client/projects/ProjectMoneyCard";
import { ProjectVisitsCard } from "@/components/client/projects/ProjectVisitsCard";
import { ProjectActivityCard } from "@/components/client/projects/ProjectActivityCard";
import { ProjectTimeCard } from "@/components/client/projects/ProjectTimeCard";
import { ProjectProfitCard } from "@/components/client/projects/ProjectProfitCard";
import { ProjectTemplateActions } from "@/components/client/projects/ProjectTemplateActions";
import { DeleteRecordButton } from "@/components/client/DeleteRecordButton";
import { DeletedRecordNotice } from "@/components/client/DeletedRecordNotice";
import { TaskForm } from "@/components/client/tasks/TaskForm";
import { TaskList } from "@/components/client/tasks/TaskList";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, canSeeMoney } from "@/lib/auth/roles";
import {
  getClientSession,
  getEnabledFeatureKeys,
  getEnabledModuleIds,
} from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { followUpAssignees } from "@/lib/db/follow-up";
import {
  getProject,
  getProjectLastNotesSavedAt,
  getProjectQuoteSource,
  getProjectMoney,
  getProjectVisits,
  listProjectEvents,
  listProjectQuotes,
} from "@/lib/db/projects";
import { listExpenses } from "@/lib/db/expenses";
import { listProjectDocuments } from "@/lib/db/project-documents";
import { lastSpokeWords } from "@/lib/company-money";
import { listTasks } from "@/lib/db/tasks";
import { getProjectTimePage } from "@/lib/db/time-entries";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { featureKey } from "@/lib/modules";
import {
  PROJECT_COST_PAGE_SIZE,
  PROJECT_FROM_QUOTE,
  PROJECT_MONEY_EMPTY,
  PROJECT_RECENT_ACTIVITY,
  PROJECTS_EMPTY,
  jobProfit,
  projectListAllowed,
} from "@/lib/projects";
import { quoteTotalWords } from "@/lib/quotes-words";
import { getServerSupabase } from "@/lib/supabase/server";
import { readDeletedRecord } from "@/lib/db/recently-deleted";
import { emptyProjectTime, TIME_PAGE_SIZE, weekStartDate } from "@/lib/time-entries";
import { formatDate } from "@/lib/utils/format";
import { z } from "zod";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ costs?: string }>;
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

  const { id } = await params;
  const result = await getProject(supabase, tenant.id, id);
  if (!result.ok) {
    return (
      <PanelError
        failure={await logPageFailure(result.error, { tenantId: tenant.id, module: "projects" })}
      />
    );
  }
  if (!result.data) {
    const deleted = await readDeletedRecord(supabase, tenant.id, "project", id);
    if (deleted.ok && deleted.data) {
      return <DeletedRecordNotice kind="project" name={deleted.data} backHref="/projects" />;
    }
    notFound();
  }
  const project = result.data;

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const currency = tenant.currency_code ?? null;
  const now = new Date();
  const today = dateInZone(now, timeZone);
  const weekStart = weekStartDate(today);
  const canWrite = can(role, "contacts.write");
  const showsMoney = canSeeMoney(role);
  const [features, enabledModuleIds] = await Promise.all([
    getEnabledFeatureKeys(tenant.id),
    getEnabledModuleIds(tenant.id),
  ]);
  const hasTasks = features.includes(featureKey("core_crm", "tasks"));
  const hasQuotes = features.includes(featureKey("core_crm", "quotes"));
  const hasCalendar = features.includes(featureKey("appointment", "calendar"));
  const hasBookingPage = enabledModuleIds.includes("booking_page");
  const hasExpenses = enabledModuleIds.includes("expenses");

  const resultList = await Promise.all([
    listProjectEvents(supabase, tenant.id, project.id, PROJECT_RECENT_ACTIVITY),
    getProjectLastNotesSavedAt(supabase, tenant.id, project.id),
    getProjectMoney(supabase, tenant.id, {
      companyId: project.companyId,
      contactId: project.contactId,
      today,
      currency,
    }),
    getProjectVisits(supabase, tenant.id, {
      contactId: project.contactId,
      timeZone,
      currency,
      now,
      include: hasCalendar || hasBookingPage,
      bookingDetailsAvailable: hasBookingPage,
    }),
    hasTasks ? listTasks(supabase, tenant.id, { projectId: project.id }) : Promise.resolve(null),
    hasTasks ? followUpAssignees(supabase) : Promise.resolve(null),
    hasQuotes
      ? listProjectQuotes(supabase, tenant.id, {
          companyId: project.companyId,
          contactId: project.contactId,
        })
      : Promise.resolve(null),
    getProjectTimePage(supabase, tenant.id, {
      projectId: project.id,
      weekStart,
      limit: TIME_PAGE_SIZE,
      offset: 0,
    }),
    hasQuotes
      ? listProjectDocuments(supabase, tenant.id, {
          companyId: project.companyId,
          contactId: project.contactId,
          today,
          timeZone,
          currency,
        })
      : Promise.resolve(null),
    hasQuotes ? getProjectQuoteSource(supabase, tenant.id, project.id) : Promise.resolve(null),
  ]);
  const costPage = Math.max(1, z.coerce.number().int().catch(1).parse((await searchParams).costs));
  const costResult = hasQuotes || hasExpenses
    ? await listExpenses(supabase, tenant.id, {
        page: 1,
        pageSize: 2000,
        projectId: project.id,
      })
    : null;
  if (costResult && !costResult.ok) {
    return (
      <PageError
        failure={await logPageFailure(costResult.error, { tenantId: tenant.id, module: "projects" })}
      />
    );
  }
  const projectCosts = costResult && costResult.ok ? costResult.data.rows : [];
  const [events, notesSavedAt, money, visits, tasks, members, quotes, timePage, documents, quoteSource] =
    resultList;
  for (const item of resultList) {
    if (item && !item.ok) {
      return (
        <PageError
          failure={await logPageFailure(item.error, { tenantId: tenant.id, module: "projects" })}
        />
      );
    }
  }

  const projectEvents = events && events.ok ? events.data : [];
  const lastNotesSavedAt = notesSavedAt && notesSavedAt.ok ? notesSavedAt.data : null;
  const projectMoney = money && money.ok ? money.data : PROJECT_MONEY_EMPTY;
  const projectVisits = visits && visits.ok ? visits.data : [];
  const projectTasks = tasks && tasks.ok ? tasks.data.rows : [];
  const owners = members && members.ok ? members.data : [];
  const ownerLabels = Object.fromEntries(owners.map((row) => [row.id, row.label]));
  const projectQuotes = quotes && quotes.ok ? quotes.data : [];
  const projectTime = timePage && timePage.ok ? timePage.data : emptyProjectTime();
  const projectDocuments = documents && documents.ok ? documents.data : null;
  const projectQuote = quoteSource && quoteSource.ok ? quoteSource.data : null;
  const invoicesHref = project.companyId ? `/invoices?company=${project.companyId}` : "/invoices";
  const progressFacts = [
    project.startDate
      ? `Started ${formatDate(`${project.startDate}T12:00:00Z`, "UTC")}`
      : "No start day set",
    lastSpokeWords(projectDocuments?.lastActivityAt ?? null, now),
    `${projectMoney.overdueCount} ${projectMoney.overdueCount === 1 ? "invoice" : "invoices"} past ${projectMoney.overdueCount === 1 ? "its" : "their"} due day`,
  ];
  const quotesHref = project.companyId
    ? `/quotes?company=${project.companyId}`
    : "/quotes";

  return (
    <>
      <PageHeader
        backHref="/projects"
        breadcrumbs={[{ label: "Projects", href: "/projects" }, { label: project.name }]}
        actions={
          <>
            <div className="min-w-36">
              <ProjectStageSelect projectId={project.id} name={project.name} stage={project.stage} />
            </div>
            <ProjectDialog project={project} currency={currency} />
            {canWrite ? (
              <DeleteRecordButton
                type="project"
                id={project.id}
                name={project.name}
                redirectTo="/projects"
              />
            ) : null}
          </>
        }
      />

      <div className="space-y-4">
        <ProjectHeaderCard project={project} currency={currency} />

        {projectQuote ? (
          <p className="text-sm text-muted">
            {PROJECT_FROM_QUOTE.fromLabel}{" "}
            <Link
              href={`/quotes/${projectQuote.id}`}
              className="inline-flex min-h-11 items-center font-medium text-accent underline-offset-2 hover:underline"
            >
              {projectQuote.number}
            </Link>
            .
          </p>
        ) : null}

        {!project.companyId ? (
          <Card>
            <CardBody className="flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="text-sm text-muted">{PROJECTS_EMPTY.companyMissing}</p>
              <ProjectDialog
                project={project}
                currency={currency}
                triggerLabel="Add company"
                triggerVariant="secondary"
                triggerSize="sm"
              />
            </CardBody>
          </Card>
        ) : null}

        <p className="text-sm text-muted wrap-anywhere">{progressFacts.join(" · ")}</p>

        {showsMoney ? (
          <ProjectMoneyCard
            money={projectMoney}
            valueCents={project.valueCents}
            currency={currency}
            expenses={projectCosts}
            costsEnabled={hasExpenses}
            invoicesHref={invoicesHref}
          />
        ) : null}

        <Card>
          <CardHeader
            title="Tasks"
            icon={<ListChecks className="size-4" aria-hidden />}
            action={
              hasTasks && canWrite ? (
                <TaskForm
                  today={today}
                  owners={owners}
                  openHref={`/projects/${project.id}`}
                  project={{ id: `project:${project.id}`, label: project.name }}
                />
              ) : null
            }
          />
          <CardBody flush className="border-t border-hairline">
            {projectTasks.length === 0 ? (
              hasTasks && canWrite ? (
                <ProjectTemplateActions projectId={project.id} />
              ) : (
                <p className="p-4 text-sm text-muted">{PROJECTS_EMPTY.tasks}</p>
              )
            ) : (
              <TaskList
                tasks={projectTasks}
                ownerLabels={ownerLabels}
                today={today}
                timeZone={timeZone}
                canWrite={canWrite}
                runningTimer={projectTime.running}
                canTrackTime
              />
            )}
          </CardBody>
        </Card>

        {hasQuotes && showsMoney ? (
          <ProjectProfitCard
            profit={jobProfit(projectMoney, projectCosts, currency ?? "USD")}
            currency={currency ?? "USD"}
            expenses={projectCosts.slice((costPage - 1) * PROJECT_COST_PAGE_SIZE, costPage * PROJECT_COST_PAGE_SIZE)}
            totalMinutes={projectTime.totalMinutes}
            costsEnabled={hasExpenses}
            expensesHref="/expenses"
            invoicesHref={
              project.companyId ? `/invoices?company=${project.companyId}` : "/invoices"
            }
            showMoreHref={
              projectCosts.length > costPage * PROJECT_COST_PAGE_SIZE
                ? `/projects/${project.id}?costs=${costPage + 1}`
                : null
            }
          />
        ) : null}

        <ProjectTimeCard
          projectId={project.id}
          summary={projectTime}
          weekStart={weekStart}
          currentUserId={session.data.userId}
          isOwner={role === "client_admin"}
          canWrite={canWrite}
          today={today}
        />

        <div className="grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-2">
          <ProjectVisitsCard visits={projectVisits} workWord={tenant.work_word} />
          <ProjectActivityCard events={projectEvents} timeZone={timeZone} />
        </div>

        <div className="grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-2">
          {projectDocuments ? (
            <ProjectDocumentsCard documents={projectDocuments} seeAllHref={invoicesHref} />
          ) : null}

          <Card>
            <CardHeader title="Notes" />
            <CardBody className="border-t border-hairline">
              <ProjectNotesForm
                projectId={project.id}
                notes={project.notes}
                lastSavedAt={lastNotesSavedAt}
                timeZone={timeZone}
              />
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
