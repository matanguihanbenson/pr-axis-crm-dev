"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { startTimerAction, stopTimerAction } from "@/app/(client)/time/actions";
import {
  TIME_COPY,
  alreadyTimingLine,
  formatDuration,
  startTimerDecision,
  type RunningTimer,
} from "@/lib/time-entries";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

type ConfirmStart = {
  taskId: string;
  taskTitle: string;
  existingTaskTitle: string;
  line: string;
};

export function useTaskTimer(
  initialRunning: RunningTimer | null,
  options: { onStopped?: (result: { minutes: number; spentOn: string }) => void } = {},
) {
  const [running, setRunning] = useState<RunningTimer | null>(initialRunning);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmStart | null>(null);
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    setRunning(initialRunning);
  }, [
    initialRunning?.id,
    initialRunning?.taskId,
    initialRunning?.taskTitle,
    initialRunning?.startedAt,
  ]);

  async function doStart(taskId: string, taskTitle: string, stopExisting: boolean) {
    setPendingTaskId(taskId);
    try {
      const result = await startTimerAction({ taskId, stopExisting });
      if (result.error) {
        if (result.needsConfirm) {
          const existingTaskTitle = result.runningTaskTitle?.trim() || "another task";
          setConfirm({
            taskId,
            taskTitle,
            existingTaskTitle,
            line: alreadyTimingLine(existingTaskTitle),
          });
          return;
        }
        toast.show(toastFailed("start the timer", result.error));
        return;
      }
      if (result.timer) {
        setRunning({ ...result.timer, taskTitle: result.timer.taskTitle ?? taskTitle });
      }
      toast.show(TOAST_COPY.timeTimerStarted(taskTitle));
      router.refresh();
    } catch {
      toast.show(
        toastFailed("start the timer", "The timer did not start. Reload the page and try again."),
      );
    } finally {
      setPendingTaskId(null);
    }
  }

  function start(taskId: string, taskTitle: string) {
    const decision = startTimerDecision(
      running ? { taskId: running.taskId, taskTitle: running.taskTitle } : null,
      { taskId, taskTitle },
    );
    if (decision.kind === "already") {
      toast.info(decision.message);
      return;
    }
    if (decision.kind === "confirm") {
      setConfirm({
        taskId,
        taskTitle,
        existingTaskTitle: decision.existingTaskTitle,
        line: decision.message,
      });
      return;
    }
    void doStart(taskId, taskTitle, false);
  }

  async function stop() {
    if (!running || stopping) return;
    setStopping(true);
    try {
      const result = await stopTimerAction(running.id);
      if (result.error) {
        toast.show(toastFailed("stop the timer", result.error));
        return;
      }
      setRunning(null);
      if (result.minutes != null) {
        toast.show(TOAST_COPY.timeTimerStopped(formatDuration(result.minutes)));
        options.onStopped?.({ minutes: result.minutes, spentOn: result.spentOn ?? "" });
      } else {
        toast.success(TIME_COPY.timerStopped);
      }
      router.refresh();
    } catch {
      toast.show(
        toastFailed("stop the timer", "The timer did not stop. Reload the page and try again."),
      );
    } finally {
      setStopping(false);
    }
  }

  const confirmDialog = (
    <ConfirmDialog
      open={confirm !== null}
      title={TIME_COPY.confirmStartTitle}
      description={confirm?.line ?? ""}
      confirmLabel={TIME_COPY.confirmStartLabel}
      destructive={false}
      onClose={() => {
        if (pendingTaskId === null) setConfirm(null);
      }}
      onConfirm={async () => {
        const target = confirm;
        if (!target) return;
        await doStart(target.taskId, target.taskTitle, true);
      }}
    />
  );

  return { running, pendingTaskId, stopping, start, stop, confirmDialog };
}
