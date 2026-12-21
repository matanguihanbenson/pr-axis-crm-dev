"use client";

import { useEffect, useState } from "react";
import { Play, Square } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TIME_COPY, formatTimerClock, type RunningTimer } from "@/lib/time-entries";

function RunningClock({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return (
    <span
      className="tabular-nums text-xs font-medium text-ink"
      title="Running time"
      suppressHydrationWarning
    >
      {formatTimerClock(startedAt, now)}
    </span>
  );
}

export function TaskTimerControl({
  taskId,
  taskTitle,
  running,
  pendingTaskId,
  stopping,
  onStart,
  onStop,
}: {
  taskId: string;
  taskTitle: string;
  running: RunningTimer | null;
  pendingTaskId: string | null;
  stopping: boolean;
  onStart: (taskId: string, taskTitle: string) => void;
  onStop: () => void;
}) {
  const onThisTask = running !== null && running.taskId === taskId;
  if (onThisTask && running) {
    return (
      <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
        <RunningClock startedAt={running.startedAt} />
        <Button
          type="button"
          size="sm"
          variant="secondary"
          icon={<Square aria-hidden />}
          disabled={stopping}
          isLoading={stopping}
          aria-label={`${TIME_COPY.stop} timer for ${taskTitle}`}
          onClick={onStop}
        >
          {stopping ? TIME_COPY.stopping : TIME_COPY.stop}
        </Button>
      </span>
    );
  }
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      icon={<Play aria-hidden />}
      disabled={pendingTaskId === taskId}
      isLoading={pendingTaskId === taskId}
      aria-label={`${TIME_COPY.start} timer for ${taskTitle}`}
      onClick={() => onStart(taskId, taskTitle)}
    >
      {pendingTaskId === taskId ? TIME_COPY.starting : TIME_COPY.start}
    </Button>
  );
}
