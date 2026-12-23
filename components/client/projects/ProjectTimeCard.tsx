"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Clock } from "lucide-react";
import { LogTimeButton } from "@/components/client/time/LogTimeDialog";
import { DataTable, type Column } from "@/components/shared/DataTable";
import { RowActions } from "@/components/shared/RowActions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { deleteTimeEntryAction, loadProjectTimeAction } from "@/app/(client)/time/actions";
import {
  TIME_COPY,
  formatDuration,
  formatHours,
  isDateInWeek,
  type ProjectTimeData,
  type TimeEntryRow,
} from "@/lib/time-entries";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { formatDate } from "@/lib/utils/format";

export function ProjectTimeCard({
  projectId,
  summary,
  weekStart,
  currentUserId,
  isOwner,
  canWrite,
  today,
}: {
  projectId: string;
  summary: ProjectTimeData;
  weekStart: string;
  currentUserId: string;
  isOwner: boolean;
  canWrite: boolean;
  today: string;
}) {
  const toast = useToast();
  const [entries, setEntries] = useState<TimeEntryRow[]>(summary.entries);
  const [totalMinutes, setTotalMinutes] = useState(summary.totalMinutes);
  const [weekMinutes, setWeekMinutes] = useState(summary.weekMinutes);
  const [hasMore, setHasMore] = useState(summary.hasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEntries(summary.entries);
    setTotalMinutes(summary.totalMinutes);
    setWeekMinutes(summary.weekMinutes);
    setHasMore(summary.hasMore);
  }, [summary]);

  async function loadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const result = await loadProjectTimeAction(projectId, entries.length);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("load more time entries", result.error));
        return;
      }
      const incoming = result.entries ?? [];
      setEntries((current) => {
        const seen = new Set(current.map((entry) => entry.id));
        return [...current, ...incoming.filter((entry) => !seen.has(entry.id))];
      });
      setHasMore(Boolean(result.hasMore));
    } catch {
      const line = "More time entries did not load. Reload the page and try again.";
      setError(line);
      toast.show(toastFailed("load more time entries", line));
    } finally {
      setLoadingMore(false);
    }
  }

  async function removeEntry(entry: TimeEntryRow) {
    const previousEntries = entries;
    const previousTotal = totalMinutes;
    const previousWeek = weekMinutes;
    const previousHasMore = hasMore;

    setEntries((current) => current.filter((row) => row.id !== entry.id));
    setTotalMinutes((current) => Math.max(0, current - entry.minutes));
    if (isDateInWeek(entry.spentOn, weekStart, today)) {
      setWeekMinutes((current) => Math.max(0, current - entry.minutes));
    }
    setError(null);

    try {
      const result = await deleteTimeEntryAction(entry.id);
      if (result.error) {
        setEntries(previousEntries);
        setTotalMinutes(previousTotal);
        setWeekMinutes(previousWeek);
        setHasMore(previousHasMore);
        setError(result.error);
        toast.show(toastFailed("delete the time entry", result.error));
        return;
      }
      toast.show(TOAST_COPY.timeEntryDeleted());
    } catch {
      setEntries(previousEntries);
      setTotalMinutes(previousTotal);
      setWeekMinutes(previousWeek);
      setHasMore(previousHasMore);
      const line = "The time entry was not deleted. Reload the page and try again.";
      setError(line);
      toast.show(toastFailed("delete the time entry", line));
    }
  }

  const columns: Column<TimeEntryRow>[] = [
    {
      key: "person",
      header: "Person",
      render: (entry) => <span className="text-ink">{entry.creatorLabel}</span>,
    },
    {
      key: "task",
      header: "Task",
      render: (entry) =>
        entry.taskId ? (
          <Link
            href={`/tasks/${entry.taskId}`}
            className="touch-target inline-flex min-h-11 items-center font-medium text-accent underline-offset-2 hover:underline"
          >
            {entry.taskTitle ?? TIME_COPY.noTask}
          </Link>
        ) : (
          <span className="text-muted">{TIME_COPY.noTask}</span>
        ),
    },
    {
      key: "date",
      header: "Date",
      render: (entry) => (
        <time dateTime={entry.spentOn} className="tabular-nums text-muted">
          {formatDate(entry.spentOn, "UTC")}
        </time>
      ),
    },
    {
      key: "duration",
      header: "Duration",
      render: (entry) => (
        <span className="font-medium tabular-nums text-ink">
          {formatDuration(entry.minutes)}
        </span>
      ),
    },
    {
      key: "note",
      header: "Note",
      render: (entry) => (
        <span className="wrap-anywhere text-muted">{entry.note ?? TIME_COPY.noNote}</span>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader
        title={TIME_COPY.title}
        icon={<Clock className="size-4" aria-hidden />}
        description="Hours logged on this project, newest first."
        action={
          canWrite ? <LogTimeButton projectId={projectId} today={today} /> : null
        }
      />
      <CardBody flush className="border-t border-hairline">
        <dl className="grid grid-cols-2 gap-4 p-4">
          <div className="min-w-0">
            <dt className="text-xs text-muted">{TIME_COPY.totalLogged}</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums text-ink">
              {formatHours(totalMinutes)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted">{TIME_COPY.thisWeek}</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums text-ink">
              {formatHours(weekMinutes)}
            </dd>
          </div>
        </dl>
        <div className="border-t border-hairline">
          {entries.length === 0 ? (
            <p className="p-4 text-sm text-muted">{TIME_COPY.emptyEntries}</p>
          ) : (
            <DataTable
              embedded
              rows={entries}
              getRowKey={(entry) => entry.id}
              columns={columns}
              actions={
                canWrite
                  ? (entry) =>
                      entry.createdBy === currentUserId || isOwner ? (
                        <RowActions
                          name={entry.taskTitle ?? formatDuration(entry.minutes)}
                          items={[
                            {
                              label: TIME_COPY.deleteEntry,
                              icon: "delete",
                              destructive: true,
                              confirm: {
                                title: TIME_COPY.confirmDeleteTitle,
                                description: `Delete ${formatDuration(entry.minutes)} for ${entry.taskTitle ?? "this project"}? This cannot be undone.`,
                                confirmLabel: TIME_COPY.confirmDeleteLabel,
                              },
                              onSelect: () => removeEntry(entry),
                            },
                          ]}
                        />
                      ) : null
                  : undefined
              }
            />
          )}
        </div>
        {error ? (
          <p role="alert" className="border-t border-hairline px-4 py-2 text-xs text-danger">
            {error}
          </p>
        ) : null}
        {hasMore ? (
          <div className="border-t border-hairline px-4 py-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="touch-target min-h-11"
              disabled={loadingMore}
              isLoading={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore ? TIME_COPY.loadingMore : TIME_COPY.showMore}
            </Button>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
