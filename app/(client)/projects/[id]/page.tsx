import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, FolderKanban, History, ListChecks, ReceiptText } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageError, PanelError } from "@/components/shared/PageError";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ProjectDialog } from "@/components/client/projects/ProjectDialog";
import { ProjectNotesForm } from "@/components/client/projects/ProjectNotesForm";
import { ProjectStageSelect } from "@/components/client/projects/ProjectStageSelect";
import { TaskForm } from "@/components/client/tasks/TaskForm";
import { TaskList } from "@/components/client/tasks/TaskList";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession, getEnabledFeatureKeys } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { followUpAssignees } from "@/lib/db/follow-up";
import {
  getProject,
  listProjectEvents,
  listProjectInvoices,
  listProjectQuotes,
} from "@/lib/db/projects";
import { listTasks } from "@/lib/db/tasks";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { invoiceTotalWords } from "@/lib/invoice-words";
import { featureKey } from "@/lib/modules";
import {
  PROJECTS_EMPTY,
  projectEventWords,
  projectListAllowed,
  projectStageLabel,
  projectStageTone,
} from "@/lib/projects";
import { quoteTotalWords } from "@/lib/quotes-words";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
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
  const project = result.data;
  if (!project) notFound();

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const currency = tenant.currency_code ?? null;
  const today = dateInZone(new Date(), timeZone);
  const canWrite = can(role, "contacts.write");
  const features = await getEnabledFeatureKeys(tenant.id);
  const hasTasks = features.includes(featureKey("core_crm", "tasks"));
  const hasQuotes = features.includes(featureKey("core_crm", "quotes"));

  const resultList = await Promise.all([
    listProjectEvents(supabase, tenant.id, project.id),
    hasTasks ? listTasks(supabase, tenant.id, { projectId: project.id }) : Promise.resolve(null),
    hasTasks ? followUpAssignees(supabase) : Promise.resolve(null),
    hasQuotes
      ? listProjectQuotes(supabase, tenant.id, {
          companyId: project.companyId,
          contactId: project.contactId,
        })
      : Promise.resolve(null),
    hasQuotes
      ? listProjectInvoices(supabase, tenant.id, {
          companyId: project.companyId,
          contactId: project.contactId,
        })
      : Promise.resolve(null),
  ]);
  const [events, tasks, members, quotes, invoices] = resultList;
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
  const projectTasks = tasks && tasks.ok ? tasks.data.rows : [];
  const owners = members && members.ok ? members.data : [];
  const ownerLabels = Object.fromEntries(owners.map((row) => [row.id, row.label]));
  const projectQuotes = quotes && quotes.ok ? quotes.data : [];
  const projectInvoices = invoices && invoices.ok ? invoices.data : [];
  const lastNotesSavedAt =
    projectEvents.find((event) => event.kind === "notes_changed")?.createdAt ?? null;
  const quotesHref = project.companyId
    ? `/quotes?company=${project.companyId}`
    : "/quotes";
  const invoicesHref = "/invoices";

  const headerDescription = (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
      <span>
        Company:{" "}
        {project.companyId && project.companyName ? (
          <Link href={`/companies/${project.companyId}`} className="text-accent hover:underline">
            {project.companyName}
          </Link>
        ) : (
          "None"
        )}
      </span>
      <span>
        Person:{" "}
        {project.contactId && project.contactName ? (
          <Link href={`/contacts/${project.contactId}`} className="text-accent hover:underline">
            {project.contactName}
          </Link>
        ) : (
          "None"
        )}
      </span>
      <span>
        Start: {project.startDate ? formatDate(project.startDate, timeZone) : "Not set"}
      </span>
      <span>Due: {project.dueDate ? formatDate(project.dueDate, timeZone) : "No due date"}</span>
      <span>
        Value:{" "}
        {project.valueCents == null
          ? "No value"
          : formatMoney(project.valueCents / 100, currency ?? "USD")}
      </span>
    </span>
  );

  return (
    <>
      <PageHeader
        title={project.name}
        backHref="/projects"
        breadcrumbs={[{ label: "Projects", href: "/projects" }, { label: project.name }]}
        description={headerDescription}
        badges={
          <Badge tone={projectStageTone(project.stage)}>{projectStageLabel(project.stage)}</Badge>
        }
        actions={
          <>
            <div className="min-w-36">
              <ProjectStageSelect projectId={project.id} name={project.name} stage={project.stage} />
            </div>
            <ProjectDialog project={project} currency={currency} />
          </>
        }
      />

      {!project.companyId ? (
        <Card className="mb-4">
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

      <Card className="mb-4">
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

      <div className="mb-4 grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-3">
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
              <p className="p-4 text-sm text-muted">{PROJECTS_EMPTY.tasks}</p>
            ) : (
              <TaskList
                tasks={projectTasks}
                ownerLabels={ownerLabels}
                today={today}
                timeZone={timeZone}
                history={false}
                canWrite={canWrite}
              />
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Quotes"
            icon={<FileText className="size-4" aria-hidden />}
            action={
              hasQuotes ? (
                <Button href={quotesHref} variant="secondary" size="sm">
                  Open quotes
                </Button>
              ) : null
            }
          />
          <CardBody flush className="border-t border-hairline">
            {projectQuotes.length === 0 ? (
              <p className="p-4 text-sm text-muted">{PROJECTS_EMPTY.quotes}</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {projectQuotes.map((quote) => (
                  <li key={quote.id}>
                    <Link
                      href={`/quotes/${quote.id}`}
                      className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm hover:text-accent"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{quote.title}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <span className="tabular-nums">{quote.number}</span>
                          <Badge tone="neutral">{quote.statusWords}</Badge>
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-medium tabular-nums text-ink">
                        {quoteTotalWords(quote.totalCents, currency)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Invoices"
            icon={<ReceiptText className="size-4" aria-hidden />}
            action={
              hasQuotes ? (
                <Button href={invoicesHref} variant="secondary" size="sm">
                  Open invoices
                </Button>
              ) : null
            }
          />
          <CardBody flush className="border-t border-hairline">
            {projectInvoices.length === 0 ? (
              <p className="p-4 text-sm text-muted">{PROJECTS_EMPTY.invoices}</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {projectInvoices.map((invoice) => (
                  <li key={invoice.id}>
                    <Link
                      href={`/invoices/${invoice.id}`}
                      className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm hover:text-accent"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium tabular-nums text-ink">
                          {invoice.number}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <Badge tone="neutral">{invoice.stateWords}</Badge>
                          <span className="tabular-nums">
                            Due {formatDate(invoice.dueDate, timeZone)}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-medium tabular-nums text-ink">
                        {invoiceTotalWords(invoice.totalCents, invoice.currency)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Timeline"
          icon={<History className="size-4" aria-hidden />}
          description="What happened on this project, newest first."
        />
        <CardBody flush className="border-t border-hairline">
          {projectEvents.length === 0 ? (
            <p className="p-4 text-sm text-muted">{PROJECTS_EMPTY.timeline}</p>
          ) : (
            <ol className="divide-y divide-hairline">
              {projectEvents.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-sm"
                >
                  <span className="min-w-0 text-ink">
                    {projectEventWords(event.kind, event.fromStage, event.toStage)}
                  </span>
                  <span className="text-xs text-muted">
                    <time dateTime={event.createdAt}>
                      {formatDateTime(event.createdAt, timeZone)}
                    </time>{" "}
                    · {event.actorLabel}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardBody>
      </Card>
    </>
  );
}
