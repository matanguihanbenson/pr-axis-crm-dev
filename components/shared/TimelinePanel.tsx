import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  CircleDollarSign,
  ExternalLink,
  FileText,
  History,
  Mail,
  ReceiptText,
  StickyNote,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  TIMELINE_MAX_PAGE,
  type ActionStripCell,
  type TimelineEntry,
  type TimelineKind,
} from "@/lib/timeline";
import { formatDateTime } from "@/lib/utils/format";

const TIMELINE_ICONS: Record<TimelineKind, LucideIcon> = {
  note: StickyNote,
  visit: CalendarDays,
  invoice: ReceiptText,
  email: Mail,
  deal: BriefcaseBusiness,
  pipeline: TrendingUp,
  quote: FileText,
  payment: CircleDollarSign,
};

function StripCell({ label, value, detail, href, media }: ActionStripCell) {
  const body = (
    <>
      {media ? <span className="shrink-0">{media}</span> : null}
      <span className="min-w-0">
        <span className="block text-xs text-muted">{label}</span>
        <span className="mt-0.5 block text-sm font-semibold tabular-nums wrap-anywhere text-ink">
          {value}
        </span>
        {detail ? <span className="mt-0.5 block text-xs wrap-anywhere text-muted">{detail}</span> : null}
      </span>
    </>
  );
  return (
    <div className="min-w-0 sm:border-l sm:border-hairline sm:pl-4 sm:first:border-l-0 sm:first:pl-0">
      {href ? (
        <Link
          href={href}
          className="flex min-h-11 items-center gap-3 rounded-sm py-1 hover:text-accent"
        >
          {body}
        </Link>
      ) : (
        <div className="flex min-h-11 items-center gap-3 py-1">{body}</div>
      )}
    </div>
  );
}

export function ActionStrip({ cells }: { cells: ActionStripCell[] }) {
  if (cells.length === 0) return null;
  const gridClass =
    cells.length >= 4
      ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      : cells.length === 3
        ? "grid grid-cols-1 gap-4 sm:grid-cols-3"
        : cells.length === 2
          ? "grid grid-cols-1 gap-4 sm:grid-cols-2"
          : "grid grid-cols-1 gap-4";

  return (
    <Card>
      <CardBody className={gridClass}>
        {cells.map((cell) => (
          <StripCell key={cell.label} {...cell} />
        ))}
      </CardBody>
    </Card>
  );
}

export function TimelinePanel({
  entries,
  hasMore,
  page,
  timeZone,
  baseHref,
  description,
  emptyTitle,
  maxPage = TIMELINE_MAX_PAGE,
  title = "Timeline",
  icon,
  action,
}: {
  entries: TimelineEntry[];
  hasMore: boolean;
  page: number;
  timeZone: string;
  baseHref: string;
  description: string;
  emptyTitle: string;
  maxPage?: number;
  title?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  const showMoreHref =
    hasMore && page < maxPage ? `${baseHref}?tl=${page + 1}#timeline` : null;

  return (
    <div id="timeline" className="min-w-0 scroll-mt-4">
      <Card>
        <CardHeader
          title={title}
          icon={icon ?? <History className="size-4" aria-hidden />}
          description={description}
          action={action}
        />
        <CardBody flush className="border-t border-hairline">
          {entries.length === 0 ? (
            <div className="p-4">
              <EmptyState compact icon={History} title={emptyTitle} />
            </div>
          ) : (
            <>
              <ol className="divide-y divide-hairline">
                {entries.map((entry) => {
                  const Icon = TIMELINE_ICONS[entry.kind];
                  return (
                    <li key={entry.key} className="flex items-start gap-3 px-4 py-2">
                      <span
                        className={`mt-2 flex size-7 shrink-0 items-center justify-center rounded-full border ${
                          entry.failed
                            ? "border-danger/30 bg-danger/5 text-danger"
                            : "border-hairline bg-surface text-muted"
                        }`}
                      >
                        <Icon className="size-3.5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Link
                            href={entry.href}
                            prefetch={false}
                            className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm font-medium text-ink hover:text-accent"
                          >
                            <span className="wrap-anywhere">{entry.title}</span>
                            <ArrowRight aria-hidden className="size-3.5 shrink-0" />
                          </Link>
                          {entry.state ? <Badge tone={entry.tone}>{entry.state}</Badge> : null}
                          <time
                            dateTime={entry.at}
                            className="ml-auto shrink-0 text-[0.6875rem] tabular-nums text-muted"
                          >
                            {formatDateTime(entry.at, timeZone)}
                          </time>
                        </div>
                        {entry.detail ? (
                          <p className="-mt-1 whitespace-pre-line text-xs wrap-anywhere text-muted">{entry.detail}</p>
                        ) : null}
                        {entry.secondaryHref ? (
                          <Link
                            href={entry.secondaryHref.href}
                            prefetch={false}
                            className="inline-flex min-h-11 items-center gap-1 text-xs text-accent hover:underline"
                          >
                            {entry.secondaryHref.label}
                            <ExternalLink aria-hidden className="size-3" />
                          </Link>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
              {showMoreHref ? (
                <nav aria-label="Timeline pagination" className="border-t border-hairline px-4 py-1">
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
    </div>
  );
}
