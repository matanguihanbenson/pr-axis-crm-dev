"use client";

import { useState } from "react";
import Link from "next/link";
import { AlarmClock, CalendarDays, ListChecks, UserRound } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { RowActions } from "@/components/shared/RowActions";
import { useTaskCompletion, useTaskSnooze } from "@/components/client/tasks/useTaskCompletion";
import { FOLLOW_UP_EMPTY, FOLLOW_UP_GROUPS, followUpDueWords, groupFollowUps } from "@/lib/follow-ups";
import type { FollowUpRow } from "@/lib/db/follow-ups";

export function FollowUpsList({
  rows,
  total,
  overdue,
  today,
  ownerLabels,
  canWrite,
  filtered,
  clearHref,
}: {
  rows: FollowUpRow[];
  total: number;
  overdue: number;
  today: string;
  ownerLabels: Record<string, string>;
  canWrite: boolean;
  filtered: boolean;
  clearHref: string;
}) {
  const { value: open, isPending, complete } = useTaskCompletion<FollowUpRow[]>({
    value: rows,
    nextValue: (current, request) => current.filter((row) => row.id !== request.taskId),
  });
  const { snooze } = useTaskSnooze();
  const [snoozing, setSnoozing] = useState<string | null>(null);

  if (open.length === 0) {
    return filtered ? (
      <EmptyState
        headingLevel={2}
        icon={ListChecks}
        title={FOLLOW_UP_EMPTY.filter}
        description="Clear the search and show every owner to see all open work."
        action={
          <Link href={clearHref} className="text-xs text-accent hover:underline">
            Clear the filter
          </Link>
        }
      />
    ) : (
      <EmptyState
        headingLevel={2}
        icon={ListChecks}
        title={FOLLOW_UP_EMPTY.page}
        description={FOLLOW_UP_EMPTY.pageHint}
        action={
          <Link href="/tasks" className="text-xs text-accent hover:underline">
            Open tasks
          </Link>
        }
      />
    );
  }

  const groups = groupFollowUps(open, today);

  async function snoozeRow(taskId: string) {
    setSnoozing(taskId);
    try {
      await snooze(taskId);
    } finally {
      setSnoozing(null);
    }
  }

  return (
    <>
      {total > rows.length && (
        <p className="border-b border-hairline px-4 py-2 text-xs text-muted">
          Showing the first {rows.length} of {total} open.
        </p>
      )}
      {FOLLOW_UP_GROUPS.map(({ key, label }) => {
        const items = groups[key];
        if (items.length === 0) return null;
        return (
          <section key={key} aria-labelledby={`follow-ups-${key}`}>
            <h2
              id={`follow-ups-${key}`}
              className={`flex min-h-11 items-center justify-between gap-2 border-b border-hairline bg-raised px-4 py-2 text-xs font-semibold ${
                key === "overdue" ? "text-danger" : "text-ink"
              }`}
            >
              <span className="flex items-center gap-2">
                {key === "overdue" ? (
                  <AlarmClock className="size-4" aria-hidden />
                ) : (
                  <CalendarDays className="size-4" aria-hidden />
                )}
                {label}
              </span>
              <span className="tabular-nums">{items.length}</span>
            </h2>
            <ul className="divide-y divide-hairline">
              {items.map((row) => {
                const due = followUpDueWords(row.due_date, today);
                return (
                  <li key={row.id} className="flex items-start gap-3 px-4 py-3 hover:bg-raised">
                    <article className="grid min-w-0 flex-1 items-start gap-x-4 gap-y-1 text-xs wrap-anywhere text-muted md:grid-cols-4">
                      <section className="min-w-0 md:col-span-2">
                        <h3 className="text-sm font-medium text-ink">
                          <Link
                            href={`/tasks/${row.id}`}
                            className="underline-offset-2 hover:text-accent hover:underline"
                          >
                            {row.title}
                          </Link>
                        </h3>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                          {row.contact && (
                            <Link href={`/contacts/${row.contact.id}`} className="text-accent hover:underline">
                              {row.contact.name}
                            </Link>
                          )}
                          {row.company && (
                            <Link href={`/companies/${row.company.id}`} className="text-accent hover:underline">
                              {row.company.name}
                            </Link>
                          )}
                          {!row.contact && !row.company && <span>No linked record</span>}
                        </p>
                        {row.opportunity && (
                          <p>
                            <Link href={`/pipeline/${row.opportunity.id}`} className="hover:text-accent hover:underline">
                              {row.opportunity.title}
                            </Link>
                            {row.stage ? ` · ${row.stage}` : ""}
                          </p>
                        )}
                      </section>
                      <p className="flex items-center gap-1.5">
                        <UserRound className="size-3.5 shrink-0" aria-hidden />
                        {row.owner ? (ownerLabels[row.owner] ?? "Owner unavailable") : "No owner"}
                      </p>
                      <p
                        className={`tabular-nums md:text-right ${
                          key === "overdue" ? "text-danger" : "font-medium text-ink"
                        }`}
                      >
                        {due}
                      </p>
                    </article>
                    <RowActions
                      name={row.title}
                      items={[
                        { label: "Open task", icon: "open", href: `/tasks/${row.id}` },
                        canWrite && {
                          label: "Mark done",
                          icon: "complete",
                          disabled: isPending,
                          onSelect: () => complete(row.id, true),
                        },
                        canWrite && {
                          label: "Snooze to tomorrow",
                          icon: "clock",
                          disabled: isPending || snoozing === row.id,
                          onSelect: () => snoozeRow(row.id),
                        },
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}
