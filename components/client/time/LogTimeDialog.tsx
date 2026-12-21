"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { Clock } from "lucide-react";
import { Modal } from "@/components/shared/Modal";
import { LOADING_TOAST_DELAY_MS } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { logTimeAction } from "@/app/(client)/time/actions";
import {
  TIME_COPY,
  TIME_NOTE_MAX,
  TIME_REFUSED,
  formatDuration,
  isValidDateString,
  normalizeNote,
  parseDuration,
} from "@/lib/time-entries";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { formatDate } from "@/lib/utils/format";

export function LogTimeDialog({
  open,
  onClose,
  projectId = null,
  taskId = null,
  today,
}: {
  open: boolean;
  onClose: () => void;
  projectId?: string | null;
  taskId?: string | null;
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const formId = useId();
  const timers = useRef(new Set<number>());
  const loadingIds = useRef(new Set<string>());
  const [duration, setDuration] = useState("");
  const [spentOn, setSpentOn] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDuration("");
    setSpentOn(today);
    setNote("");
    setError(null);
  }, [open, today]);

  useEffect(() => {
    const activeTimers = timers.current;
    const activeIds = loadingIds.current;
    return () => {
      for (const timer of activeTimers) window.clearTimeout(timer);
      for (const id of activeIds) toast.dismiss(id);
      activeTimers.clear();
      activeIds.clear();
    };
  }, [toast]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);

    const parsed = parseDuration(duration);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (!isValidDateString(spentOn)) {
      setError(TIME_REFUSED.date);
      return;
    }
    const cleanNote = normalizeNote(note);
    if (!cleanNote.ok) {
      setError(cleanNote.error);
      return;
    }

    setPending(true);
    let loadingId: string | undefined;
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      loadingId = toast.show(TOAST_COPY.timeLogging());
      if (loadingId) loadingIds.current.add(loadingId);
    }, LOADING_TOAST_DELAY_MS);
    timers.current.add(timer);

    try {
      const result = await logTimeAction({
        projectId,
        taskId,
        duration,
        spentOn,
        note: cleanNote.note,
      });
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("log the time", result.error));
        return;
      }
      const minutes = result.minutes ?? parsed.minutes;
      const day = result.spentOn ?? spentOn;
      toast.show(TOAST_COPY.timeLogged(formatDuration(minutes), formatDate(day, "UTC")));
      onClose();
      router.refresh();
    } catch {
      const line = "The time was not saved. Reload the page and try again.";
      setError(line);
      toast.show(toastFailed("log the time", line));
    } finally {
      window.clearTimeout(timer);
      timers.current.delete(timer);
      if (loadingId) {
        loadingIds.current.delete(loadingId);
        toast.dismiss(loadingId);
      }
      setPending(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!pending) onClose();
      }}
      title={TIME_COPY.logTime}
      description="Add the time you worked to this project."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" disabled={pending} isLoading={pending}>
            {pending ? TIME_COPY.saving : TIME_COPY.save}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={save} className="space-y-4">
        <Input
          label={TIME_COPY.duration}
          hint={TIME_COPY.durationHint}
          value={duration}
          onChange={(event) => setDuration(event.target.value)}
          placeholder="1h 30m"
          maxLength={40}
          required
        />
        <DateInput
          label={TIME_COPY.date}
          value={(spentOn || undefined) as ISODateString | undefined}
          onChange={(value) => setSpentOn(value ?? today)}
          isRequired
        />
        <Input
          label={TIME_COPY.note}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={TIME_COPY.notePlaceholder}
          maxLength={TIME_NOTE_MAX}
        />
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

export function LogTimeButton({
  projectId = null,
  taskId = null,
  today,
}: {
  projectId?: string | null;
  taskId?: string | null;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        icon={<Clock aria-hidden />}
        className="touch-target min-h-11"
        onClick={() => setOpen(true)}
      >
        {TIME_COPY.logTime}
      </Button>
      <LogTimeDialog
        open={open}
        onClose={() => setOpen(false)}
        projectId={projectId}
        taskId={taskId}
        today={today}
      />
    </>
  );
}
