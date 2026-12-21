"use client";

import { useEffect, useState } from "react";
import { TaskTimerControl } from "@/components/client/tasks/TaskTimerControl";
import { useTaskTimer } from "@/components/client/tasks/useTaskTimer";
import { formatHours, type RunningTimer } from "@/lib/time-entries";

export function TaskTimerPanel({
  taskId,
  taskTitle,
  totalMinutes,
  initialRunning,
  canWrite,
}: {
  taskId: string;
  taskTitle: string;
  totalMinutes: number;
  initialRunning: RunningTimer | null;
  canWrite: boolean;
}) {
  const [total, setTotal] = useState(totalMinutes);
  useEffect(() => {
    setTotal(totalMinutes);
  }, [totalMinutes]);
  const timer = useTaskTimer(initialRunning, {
    onStopped: ({ minutes }) => setTotal((current) => current + minutes),
  });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="tabular-nums">{formatHours(total)}</span>
      {canWrite ? (
        <TaskTimerControl
          taskId={taskId}
          taskTitle={taskTitle}
          running={timer.running}
          pendingTaskId={timer.pendingTaskId}
          stopping={timer.stopping}
          onStart={timer.start}
          onStop={timer.stop}
        />
      ) : null}
      {canWrite ? timer.confirmDialog : null}
    </div>
  );
}
