import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FolderKanban } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageError, PanelError } from "@/components/shared/PageError";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ProjectDialog } from "@/components/client/projects/ProjectDialog";
import { ProjectStageSelect } from "@/components/client/projects/ProjectStageSelect";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { getProject } from "@/lib/db/projects";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import {
  PROJECTS_EMPTY,
  projectListAllowed,
  projectStageLabel,
  projectStageTone,
} from "@/lib/projects";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";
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

  return (
    <>
      <PageHeader
        title={project.name}
        backHref="/projects"
        breadcrumbs={[{ label: "Projects", href: "/projects" }, { label: project.name }]}
        badges={
          <Badge tone={projectStageTone(project.stage)}>{projectStageLabel(project.stage)}</Badge>
        }
        actions={<ProjectDialog project={project} currency={currency} />}
      />

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-2">
        <Card>
          <CardHeader title="Stage" icon={<FolderKanban className="size-4" aria-hidden />} />
          <CardBody className="border-t border-hairline">
            <ProjectStageSelect projectId={project.id} name={project.name} stage={project.stage} />
            <p className="mt-2 text-xs text-muted">
              Changing the stage saves at once.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Details" />
          <CardBody className="border-t border-hairline">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Stat
                label="Value"
                value={
                  project.valueCents == null
                    ? "No value"
                    : formatMoney(project.valueCents / 100, currency ?? "USD")
                }
              />
              <Stat
                label="Start date"
                value={project.startDate ? formatDate(project.startDate, timeZone) : "No start date"}
              />
              <Stat
                label="Due date"
                value={project.dueDate ? formatDate(project.dueDate, timeZone) : "No due date"}
              />
              <Stat
                label="Company"
                value={
                  project.companyId && project.companyName ? (
                    <Link href={`/companies/${project.companyId}`} className="text-accent hover:underline">
                      {project.companyName}
                    </Link>
                  ) : (
                    "No company"
                  )
                }
              />
              <Stat
                label="Person"
                value={
                  project.contactId && project.contactName ? (
                    <Link href={`/contacts/${project.contactId}`} className="text-accent hover:underline">
                      {project.contactName}
                    </Link>
                  ) : (
                    "No person"
                  )
                }
              />
            </dl>
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Notes" />
          <CardBody className="border-t border-hairline">
            {project.notes ? (
              <p className="whitespace-pre-line text-sm text-ink">{project.notes}</p>
            ) : (
              <p className="text-sm text-muted">{PROJECTS_EMPTY.notes}</p>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
