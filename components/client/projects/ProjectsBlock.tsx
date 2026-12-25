import Link from "next/link";
import { ArrowRight, FolderKanban } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import type { Project } from "@/lib/db/projects";
import { type ProjectChoice, projectStageLabel, projectStageTone } from "@/lib/projects";
import { formatHours } from "@/lib/time-entries";
import { formatDate } from "@/lib/utils/format";
import { ProjectDialog } from "./ProjectDialog";

/**
 * A small Projects block on a company or person page: the work linked to this
 * record with its stage and due date. With none, one quiet line offers to add
 * the first one.
 */
export function ProjectsBlock({
  projects,
  timeZone,
  currency,
  emptyLine,
  defaultCompany = null,
  defaultContact = null,
  hoursByProject = null,
  className,
}: {
  projects: Project[];
  timeZone: string;
  currency: string | null;
  emptyLine: string;
  defaultCompany?: ProjectChoice | null;
  defaultContact?: ProjectChoice | null;
  /** Tracked minutes by project id, when the page shows hours beside each project. */
  hoursByProject?: Record<string, { totalMinutes: number }> | null;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader
        title="Projects"
        icon={<FolderKanban className="size-4" aria-hidden />}
        action={
          projects.length > 0 ? (
            <Link href="/projects" className="text-xs text-accent hover:underline">
              All projects
            </Link>
          ) : null
        }
      />
      <CardBody className="border-t border-hairline">
        {projects.length === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title={emptyLine}
            action={
              <ProjectDialog
                defaults={{ company: defaultCompany, contact: defaultContact }}
                currency={currency}
                triggerLabel="Add project"
                triggerVariant="secondary"
                triggerSize="sm"
              />
            }
          />
        ) : (
          <ul className="divide-y divide-hairline">
            {projects.map((project) => (
              <li key={project.id}>
                <Link
                  href={`/projects/${project.id}`}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">{project.name}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <Badge tone={projectStageTone(project.stage)}>
                        {projectStageLabel(project.stage)}
                      </Badge>
                      <span className="tabular-nums">
                        {project.dueDate
                          ? `Due ${formatDate(project.dueDate, timeZone)}`
                          : "No due date"}
                      </span>
                      {hoursByProject ? (
                        <span className="tabular-nums">
                          {formatHours(hoursByProject[project.id]?.totalMinutes ?? 0)} tracked
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <ArrowRight aria-hidden className="size-3.5 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
