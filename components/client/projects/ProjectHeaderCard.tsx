import Link from "next/link";
import { Building2, UserRound } from "lucide-react";
import { FactList } from "@/components/shared/FactList";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type { Project } from "@/lib/db/projects";
import { PROJECT_HEADER_EMPTY, projectStageLabel, projectStageTone } from "@/lib/projects";
import { formatDate } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

function dateWords(date: string | null): string | null {
  if (!date) return null;
  return formatDate(`${date}T12:00:00Z`, "UTC");
}

export function ProjectHeaderCard({
  project,
  currency,
}: {
  project: Project;
  currency: string | null;
}) {
  const startDate = dateWords(project.startDate);
  const targetDate = dateWords(project.dueDate);
  return (
    <Card>
      <CardBody className="space-y-4">
        <h1 className="text-lg font-semibold wrap-anywhere text-ink">{project.name}</h1>
        <FactList
          rows={[
            [
              "Client",
              project.contactId && project.contactName ? (
                <Link
                  href={`/contacts/${project.contactId}`}
                  className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-accent underline-offset-2 hover:underline"
                >
                  <UserRound className="size-4 shrink-0" aria-hidden />
                  <span className="wrap-anywhere">{project.contactName}</span>
                </Link>
              ) : (
                PROJECT_HEADER_EMPTY.client
              ),
            ],
            [
              "Company",
              project.companyId && project.companyName ? (
                <Link
                  href={`/companies/${project.companyId}`}
                  className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-accent underline-offset-2 hover:underline"
                >
                  <Building2 className="size-4 shrink-0" aria-hidden />
                  <span className="wrap-anywhere">{project.companyName}</span>
                </Link>
              ) : (
                PROJECT_HEADER_EMPTY.company
              ),
            ],
            [
              "Status",
              <Badge tone={projectStageTone(project.stage)}>
                {projectStageLabel(project.stage)}
              </Badge>,
            ],
            ["Start date", <span className="tabular-nums">{startDate ?? PROJECT_HEADER_EMPTY.startDate}</span>],
            ["Target date", <span className="tabular-nums">{targetDate ?? PROJECT_HEADER_EMPTY.targetDate}</span>],
            [
              "Project value",
              <span className="tabular-nums">
                {project.valueCents == null
                  ? PROJECT_HEADER_EMPTY.value
                  : formatMoney(project.valueCents / 100, currency ?? "USD")}
              </span>,
            ],
          ]}
        />
      </CardBody>
    </Card>
  );
}
