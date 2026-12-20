import { History } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { ProjectEvent } from "@/lib/db/projects";
import { PROJECT_RECENT_ACTIVITY, PROJECTS_EMPTY, projectEventWords } from "@/lib/projects";
import { formatDateTime } from "@/lib/utils/format";

export function ProjectActivityCard({
  events,
  timeZone,
}: {
  events: ProjectEvent[];
  timeZone: string;
}) {
  const rows = events.slice(0, PROJECT_RECENT_ACTIVITY);
  return (
    <Card>
      <CardHeader
        title="Recent activity"
        icon={<History className="size-4" aria-hidden />}
        description="The last five changes to this project, newest first."
      />
      <CardBody className="border-t border-hairline">
        {rows.length === 0 ? (
          <p className="text-sm text-muted">{PROJECTS_EMPTY.activity}</p>
        ) : (
          <ol className="divide-y divide-hairline">
            {rows.map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-sm"
              >
                <span className="min-w-0 text-ink">
                  {projectEventWords(event.kind, event.fromStage, event.toStage)}
                </span>
                <span className="text-xs tabular-nums wrap-anywhere text-muted">
                  {event.actorLabel} ·{" "}
                  <time dateTime={event.createdAt}>
                    {formatDateTime(event.createdAt, timeZone)}
                  </time>
                </span>
              </li>
            ))}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}
