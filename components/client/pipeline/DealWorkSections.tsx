import Link from "next/link";
import { ArrowRight, CalendarDays, ListChecks } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import type { DealOverview } from "@/lib/db/deal-overview";
import { DEAL_LINKED_EMPTY } from "@/lib/db/opportunities";
import { workWords } from "@/lib/visit-words";

function Row({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
    >
      <span className="min-w-0">{children}</span>
      <ArrowRight aria-hidden className="size-3.5 shrink-0" />
    </Link>
  );
}

export function DealWorkSections({
  data,
  workWord,
}: {
  data: DealOverview;
  workWord?: string | null;
}) {
  const visitWords = workWords(workWord);
  return (
    <>
      {data.showTasks ? (
        <Card>
          <CardHeader
            title="Tasks"
            icon={<ListChecks className="size-4" aria-hidden />}
            description="Open tasks for this deal, with the due date and owner."
          />
          <CardBody className="border-t border-hairline">
            {data.tasks.length === 0 ? (
              <EmptyState compact icon={ListChecks} title={DEAL_LINKED_EMPTY.tasks} />
            ) : (
              <ul className="divide-y divide-hairline">
                {data.tasks.map((task) => (
                  <li key={task.id}>
                    <Row href={task.href}>
                      <span className="block font-medium text-ink wrap-anywhere">{task.title}</span>
                      <span className="mt-0.5 block text-xs tabular-nums text-muted">
                        {task.dueWords} · {task.dueLabel} · Owner: {task.ownerName}
                      </span>
                    </Row>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}

      {data.showVisits ? (
        <Card>
          <CardHeader
            title={visitWords.many}
            icon={<CalendarDays className="size-4" aria-hidden />}
            description={`${visitWords.many} linked to this deal's contact.`}
          />
          <CardBody className="border-t border-hairline">
            {data.visits.length === 0 ? (
              <EmptyState compact icon={CalendarDays} title={DEAL_LINKED_EMPTY.visits} />
            ) : (
              <ul className="divide-y divide-hairline">
                {data.visits.map((visit) => (
                  <li key={visit.id}>
                    <Row href={visit.href}>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium tabular-nums text-ink">
                          {visit.day}, {visit.time}
                        </span>
                        <Badge
                          tone={
                            visit.cancelled
                              ? "warn"
                              : visit.statusWords === "Completed"
                                ? "ok"
                                : "neutral"
                          }
                        >
                          {visit.statusWords}
                        </Badge>
                      </span>
                      <span className="mt-0.5 block text-xs text-muted wrap-anywhere">
                        {visit.name}
                        {visit.staffName ? ` · Handled by ${visit.staffName}` : ""}
                      </span>
                    </Row>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
