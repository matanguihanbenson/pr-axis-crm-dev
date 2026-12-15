import Link from "next/link";
import { Stack } from "@astryxdesign/core/Stack";
import { CalendarDays, Check, CirclePlus, History, Pencil, RotateCcw, UserRound } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import type { TaskHistoryEvent } from "@/lib/db/tasks";
import { formatDateTime } from "@/lib/utils/format";

const EVENT_LABELS: Record<TaskHistoryEvent["kind"], string> = {
  created: "Created task",
  assigned: "Changed assignment",
  edited: "Edited task",
  completed: "Completed task",
  reopened: "Reopened task",
};

const EVENT_ICONS = {
  created: CirclePlus,
  assigned: UserRound,
  edited: Pencil,
  completed: Check,
  reopened: RotateCcw,
} as const;

export function taskHistoryDescription(event: Pick<TaskHistoryEvent, "kind" | "changes" | "owner_label" | "previous_owner_label">): string {
  if (event.kind === "assigned") {
    if (!event.owner_label) return `Removed ${event.previous_owner_label ?? "the previous owner"}.`;
    if (!event.previous_owner_label) return `Assigned to ${event.owner_label}.`;
    return `Changed owner from ${event.previous_owner_label} to ${event.owner_label}.`;
  }
  if (event.kind === "edited") {
    const fields = Object.keys(event.changes).map((key) => ({
      title: "title",
      due: "due date",
      note: "notes",
      target: "linked record",
    })[key] ?? key);
    return fields.length ? `Changed ${fields.join(", ")}.` : "Updated task details.";
  }
  if (event.kind === "completed") return "Moved the task to Completed.";
  if (event.kind === "reopened") return "Returned the task to Open.";
  return "Added the task to this business.";
}

export function TaskHistory({
  events,
  timeZone,
  showTasks = false,
}: {
  events: TaskHistoryEvent[];
  timeZone: string;
  showTasks?: boolean;
}) {
  if (!events.length) {
    return (
      <EmptyState
        headingLevel={3}
        icon={History}
        title="No activity yet"
        description="Task changes will appear here as they are created or updated."
      />
    );
  }

  return (
    <ol className="divide-y divide-hairline border-t border-hairline">
      {events.map((event) => {
        const Icon = EVENT_ICONS[event.kind];
        return (
          <li key={event.id} className="flex min-w-0 items-start gap-3 px-4 py-3">
            <Stack as="span" direction="horizontal" align="center" justify="center" className="mt-0.5 size-7 shrink-0 rounded-control border border-hairline bg-raised text-muted">
              <Icon aria-hidden className="size-4" />
            </Stack>
            <section className="min-w-0 flex-1">
              <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="text-sm font-medium text-ink">{EVENT_LABELS[event.kind]}</h3>
                <time className="text-xs tabular-nums text-muted" dateTime={event.occurred_at}>
                  {formatDateTime(event.occurred_at, timeZone)}
                </time>
              </header>
              {showTasks && event.task ? (
                <Link href={`/tasks/${event.task.id}`} className="mt-0.5 inline-block text-xs font-medium text-accent hover:underline">
                  {event.task.title}
                </Link>
              ) : null}
              <p className="mt-0.5 text-xs text-muted">{taskHistoryDescription(event)}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                <UserRound aria-hidden className="size-3.5" />
                {event.actor_label}
              </p>
            </section>
          </li>
        );
      })}
    </ol>
  );
}
