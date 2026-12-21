import type { ReactNode } from "react";
import Link from "next/link";
import { Stack } from "@astryxdesign/core/Stack";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { FactList } from "@/components/shared/FactList";
import { TaskTimerPanel } from "@/components/client/tasks/TaskTimerPanel";
import { CalendarDays, CheckCircle2, ClipboardList, UserRound } from "lucide-react";
import type { TaskListItem } from "@/lib/db/tasks";
import { TASK_TARGET_KINDS, taskTarget } from "@/lib/db/tasks";
import type { TaskTimeData } from "@/lib/time-entries";
import { formatDate, formatDateTime } from "@/lib/utils/format";

export function TaskDetails({ task, ownerLabel, timeZone, loggedTime = null, canWrite = false }: {
  task: TaskListItem;
  ownerLabel: string | null;
  timeZone: string;
  loggedTime?: TaskTimeData | null;
  canWrite?: boolean;
}) {
  const target = taskTarget(task);
  const status = task.status === "done" ? "Completed" : "Open";
  const rows: Array<[string, ReactNode]> = [
    ["Status", <Badge tone={task.status === "done" ? "ok" : "neutral"}><CheckCircle2 aria-hidden className="mr-1 inline size-3.5" />{status}</Badge>],
    ["Due", <Stack as="span" direction="horizontal" gap={1.5} align="center"><CalendarDays aria-hidden className="size-4 text-muted" />{formatDate(task.due_date, timeZone)}</Stack>],
    ["Owner", <Stack as="span" direction="horizontal" gap={1.5} align="center"><UserRound aria-hidden className="size-4 text-muted" />{ownerLabel ?? "No owner"}</Stack>],
    ["Linked record", target ? <Link className="text-accent hover:underline" href={target.href}>{TASK_TARGET_KINDS[target.kind]} · {target.label}</Link> : "No linked record"],
    ["Notes", <p className="whitespace-pre-line">{task.note || "No notes added."}</p>],
    ["Created", formatDateTime(task.created_at, timeZone)],
    ["Last updated", formatDateTime(task.updated_at, timeZone)],
  ];
  if (loggedTime) {
    rows.splice(3, 0, [
      "Time logged",
      <TaskTimerPanel
        taskId={task.id}
        taskTitle={task.title}
        totalMinutes={loggedTime.totalMinutes}
        initialRunning={loggedTime.running}
        canWrite={canWrite}
      />,
    ]);
  }
  return (
    <article className="min-w-0">
      <Card>
        <CardHeader title="Task details" icon={<ClipboardList aria-hidden className="size-4" />} description="The instructions, due date, owner and linked record." />
        <CardBody className="border-t border-hairline">
          <FactList rows={rows} />
        </CardBody>
      </Card>
    </article>
  );
}
