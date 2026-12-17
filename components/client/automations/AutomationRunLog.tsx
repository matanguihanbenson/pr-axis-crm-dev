import Link from "next/link";
import { History } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  AUTOMATION_RUN_LOG_EMPTY,
  AUTOMATION_RUN_LOG_MAX_PAGE,
  type AutomationRunLogEntry,
} from "@/lib/automation-run-log";
import { formatDateTime } from "@/lib/utils/format";

export function AutomationRunLog({
  entries,
  hasMore,
  page,
  timeZone,
}: {
  entries: AutomationRunLogEntry[];
  hasMore: boolean;
  page: number;
  timeZone: string;
}) {
  const showMoreHref =
    hasMore && page < AUTOMATION_RUN_LOG_MAX_PAGE
      ? `/automations?log=${page + 1}#run-log`
      : null;

  return (
    <section id="run-log" className="mt-8 min-w-0 scroll-mt-4 space-y-3" aria-labelledby="run-log-heading">
      <div>
        <h2 id="run-log-heading" className="text-base font-semibold text-ink">
          Run log
        </h2>
        <p className="text-sm text-muted">
          Recent automation runs, newest first. Quiet hours run from 21:00 to 08:00 local time.
        </p>
      </div>

      <Card>
        <CardBody flush className="divide-y divide-hairline">
          {entries.length === 0 ? (
            <div className="p-4">
              <EmptyState compact icon={History} title={AUTOMATION_RUN_LOG_EMPTY} headingLevel={3} />
            </div>
          ) : (
            <>
              <ol className="divide-y divide-hairline">
                {entries.map((entry) => (
                  <li key={entry.id} className="min-w-0 px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold wrap-anywhere text-ink">
                          {entry.automationName}
                        </h3>
                        <p className="mt-0.5 text-xs wrap-anywhere text-muted">{entry.trigger}</p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Badge tone={entry.tone}>{entry.result}</Badge>
                        <time
                          dateTime={entry.at}
                          className="text-xs tabular-nums text-muted"
                        >
                          {formatDateTime(entry.at, timeZone)}
                        </time>
                      </div>
                    </div>

                    {entry.reason ? (
                      <p className="mt-2 text-sm wrap-anywhere text-danger">{entry.reason}</p>
                    ) : null}
                    {entry.heldNote ? (
                      <p
                        className={`mt-2 text-sm wrap-anywhere ${
                          entry.result === "Held" ? "text-muted" : "text-warn"
                        }`}
                      >
                        {entry.heldNote}
                      </p>
                    ) : null}

                    <ul className="mt-2 space-y-1">
                      {entry.steps.map((step) => (
                        <li
                          key={step.key}
                          className={`text-sm wrap-anywhere ${
                            step.status === "failed" || step.status === "skipped"
                              ? "text-danger"
                              : "text-ink"
                          }`}
                        >
                          {step.text}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
              {showMoreHref ? (
                <nav aria-label="Run log pagination" className="px-4 py-1">
                  <Link
                    href={showMoreHref}
                    prefetch={false}
                    className="inline-flex min-h-11 items-center text-sm text-accent hover:underline"
                  >
                    Show more
                  </Link>
                </nav>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
