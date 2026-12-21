import Link from "next/link";
import { Clock } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import {
  CONTACT_TIME_COPY,
  contactTimeHref,
  type ContactTimeData,
} from "@/lib/contact-time";
import { formatDuration, formatHours } from "@/lib/time-entries";
import { formatDate } from "@/lib/utils/format";

export function ContactTimeCard({
  data,
  contactId,
}: {
  data: ContactTimeData;
  contactId: string;
}) {
  const isEmpty = data.totalMinutes === 0 && data.entries.length === 0;

  return (
    <section id="contact-time" aria-labelledby="contact-time-heading" className="mt-4 min-w-0">
      <Card>
        <CardHeader
          title={<span id="contact-time-heading">{CONTACT_TIME_COPY.title}</span>}
          icon={<Clock className="size-4" aria-hidden />}
          description={CONTACT_TIME_COPY.description}
        />
        <CardBody flush className="border-t border-hairline">
          {isEmpty ? (
            <div className="p-4">
              <EmptyState compact icon={Clock} title={CONTACT_TIME_COPY.empty} />
            </div>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-4 p-4">
                <Stat
                  label={CONTACT_TIME_COPY.totalHours}
                  value={formatHours(data.totalMinutes)}
                />
                <Stat
                  label={CONTACT_TIME_COPY.thisWeek}
                  value={formatHours(data.weekMinutes)}
                />
              </dl>
              {data.entries.length > 0 ? (
                <div className="border-t border-hairline">
                  <ul className="divide-y divide-hairline">
                    {data.entries.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex min-h-11 flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 py-2 text-sm"
                      >
                        <span className="min-w-0 flex-1 basis-48">
                          <Link
                            href={entry.projectHref}
                            className="touch-target inline-flex min-h-11 items-center font-medium wrap-anywhere text-ink underline-offset-2 hover:text-accent hover:underline"
                          >
                            {entry.projectName}
                          </Link>
                          <span className="block text-xs tabular-nums text-muted wrap-anywhere">
                            <time dateTime={entry.spentOn}>{formatDate(entry.spentOn, "UTC")}</time>
                            {" · "}
                            {entry.taskTitle ?? CONTACT_TIME_COPY.noTask}
                            {" · "}
                            {entry.personLabel}
                          </span>
                        </span>
                        <span className="shrink-0 text-right font-medium tabular-nums text-ink">
                          {formatDuration(entry.minutes)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {data.hasMore ? (
                <div className="border-t border-hairline px-4 py-1">
                  <Link
                    href={contactTimeHref(contactId, data.page + 1)}
                    className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
                  >
                    {CONTACT_TIME_COPY.showMore}
                  </Link>
                </div>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
