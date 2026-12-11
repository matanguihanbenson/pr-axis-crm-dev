import Link from "next/link";
import {
  CalendarDays,
  History,
  MessageSquare,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import type { ActivityCursor, TimelineItem } from "@/lib/db/contacts";
import { formatDateTime } from "@/lib/utils/format";
const TIMELINE_ICONS: Record<TimelineItem["kind"], LucideIcon> = {
  message: MessageSquare,
  appointment: CalendarDays,
  workflow: Zap,
};

export function ActivityFeed({
  items,
  timeZone,
  baseHref,
  previous,
  next,
  hasCursor,
}: {
  items: TimelineItem[];
  timeZone: string;
  baseHref: string;
  previous?: ActivityCursor;
  next?: ActivityCursor;
  hasCursor: boolean;
}) {
  const href = (direction: "before" | "after", edge: ActivityCursor) => {
    const params = new URLSearchParams({ [direction]: [edge.at, edge.id, edge.kind].join("~") });
    return baseHref + (baseHref.includes("?") ? "&" : "?") + params.toString();
  };
  return (
    <Card>
      <CardHeader
        title="Activity"
        description="Every message, booking, and automation, newest first."
      />
      <CardBody className="border-t border-hairline">
        {items.length === 0 ? (
          <EmptyState
            icon={History}
            title="Nothing here yet"
            description="When a message goes out, a booking is made, or an automation runs, it appears here with the time and the result."
          />
        ) : (
          <ol>
            {items.map((item, index) => {
              const KindIcon = TIMELINE_ICONS[item.kind];
              const isLast = index === items.length - 1;
              return (
                <li key={item.kind + item.id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      className={`flex size-7 shrink-0 items-center justify-center rounded-full border ${
                        item.failed
                          ? "border-danger/30 bg-danger/5 text-danger"
                          : "border-hairline bg-surface text-muted"
                      }`}
                    >
                      <KindIcon className="size-3.5" aria-hidden />
                    </span>
                    {isLast ? null : (
                      <span aria-hidden className="w-px flex-1 bg-hairline" />
                    )}
                  </div>
                  <div className={`min-w-0 flex-1 ${isLast ? "" : "pb-4"}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <p className="min-w-0 break-words text-sm font-medium text-ink">
                        {item.title}
                      </p>
                      <time
                        dateTime={item.at}
                        className="shrink-0 text-[0.6875rem] text-muted"
                      >
                        {formatDateTime(item.at, timeZone)}
                      </time>
                    </div>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-muted">
                      {item.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {(previous || next || (!items.length && hasCursor)) && (
          <nav aria-label="Activity pagination" className="mt-4 flex gap-4 text-sm text-accent">
            {previous && <Link prefetch={false} href={href("after", previous)}>Previous</Link>}
            {next && <Link prefetch={false} href={href("before", next)}>Next</Link>}
            {!items.length && <Link href={baseHref}>Newest activity</Link>}
          </nav>
        )}
      </CardBody>
    </Card>
  );
}
