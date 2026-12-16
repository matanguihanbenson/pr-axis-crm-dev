import Link from "next/link";
import { History } from "lucide-react";
import { TimelinePanel } from "@/components/shared/TimelinePanel";
import type { TimelineEntry } from "@/lib/timeline";

export function RecentActivity({
  entries,
  timeZone,
  showContacts,
  showPipeline,
}: {
  entries: TimelineEntry[];
  timeZone: string;
  showContacts: boolean;
  showPipeline: boolean;
}) {
  const action =
    showContacts || showPipeline ? (
      <nav aria-label="Activity lists" className="flex flex-wrap items-center gap-1">
        {showContacts ? (
          <Link
            href="/contacts"
            className="inline-flex min-h-11 items-center rounded-sm px-2 text-xs text-accent hover:underline"
          >
            All contacts
          </Link>
        ) : null}
        {showPipeline ? (
          <Link
            href="/pipeline"
            className="inline-flex min-h-11 items-center rounded-sm px-2 text-xs text-accent hover:underline"
          >
            All deals
          </Link>
        ) : null}
      </nav>
    ) : null;

  return (
    <TimelinePanel
      title="Recent activity"
      icon={<History className="size-4" aria-hidden />}
      action={action}
      entries={entries}
      hasMore={false}
      page={1}
      timeZone={timeZone}
      baseHref="/dashboard"
      description="Newest changes across contacts and deals."
      emptyTitle="No recent activity yet."
    />
  );
}
