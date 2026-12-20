import Link from "next/link";
import { ArrowRight, CalendarDays } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PROJECTS_EMPTY, type ProjectVisit } from "@/lib/projects";
import { DEFAULT_WORK_WORD, workWords } from "@/lib/visit-words";

function visitTone(visit: ProjectVisit): "neutral" | "ok" | "warn" | "danger" {
  if (visit.cancelled) return "warn";
  if (visit.statusWords === "Completed" || visit.statusWords === "Confirmed") return "ok";
  if (visit.statusWords === "No show") return "danger";
  return "neutral";
}

export function ProjectVisitsCard({
  visits,
  workWord = DEFAULT_WORK_WORD,
}: {
  visits: ProjectVisit[];
  workWord?: unknown;
}) {
  const words = workWords(workWord);
  return (
    <Card>
      <CardHeader
        title={words.many}
        icon={<CalendarDays className="size-4" aria-hidden />}
        description="Work linked to this project's client, newest first."
      />
      <CardBody className="border-t border-hairline">
        {visits.length === 0 ? (
          <p className="text-sm text-muted">{PROJECTS_EMPTY.visits}</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {visits.map((visit) => (
              <li key={visit.id}>
                <Link
                  href={visit.href}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
                >
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium tabular-nums text-ink">
                        {visit.day}, {visit.time}
                      </span>
                      <Badge tone={visitTone(visit)}>{visit.statusWords}</Badge>
                    </span>
                    <span className="mt-0.5 block text-xs wrap-anywhere text-muted">
                      {visit.serviceName ?? visit.title}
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
