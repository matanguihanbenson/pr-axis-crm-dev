"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { LOADING_TOAST_DELAY_MS } from "@/components/shared/useOptimisticSave";
import { Button } from "@/components/ui/Button";
import { sendInvoiceReminderAction } from "@/app/(client)/invoices/actions";
import { INVOICE_REMINDER } from "@/lib/invoice-reminders";

/**
 * Send one reminder for an overdue invoice. The reminder log and count change
 * only after the server confirms the mail went out.
 */
export function InvoiceReminderSendButton({
  invoiceId,
  canWrite,
  canRemind,
}: {
  invoiceId: string;
  canWrite: boolean;
  canRemind: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timers = useRef(new Set<number>());
  const loadingIds = useRef(new Set<string>());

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

  if (!canWrite || !canRemind) return null;

  async function sendReminder() {
    setError(null);
    setPending(true);
    let loadingId: string | undefined;
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      loadingId = toast.show({
        type: "loading",
        title: INVOICE_REMINDER.sendingToast,
        duration: null,
      });
      if (loadingId) loadingIds.current.add(loadingId);
    }, LOADING_TOAST_DELAY_MS);
    timers.current.add(timer);
    try {
      const result = await sendInvoiceReminderAction(invoiceId);
      if (result.error) {
        setError(result.error);
        toast.error("Not sent", result.error);
        return;
      }
      toast.success(INVOICE_REMINDER.sent, INVOICE_REMINDER.sentDetail);
      router.refresh();
    } catch {
      const message = INVOICE_REMINDER.failed;
      setError(message);
      toast.error("Not sent", message);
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
    <div>
      <Button
        type="button"
        size="sm"
        variant="primary"
        className="min-h-11 sm:min-h-0"
        disabled={pending}
        isLoading={pending}
        onClick={() => void sendReminder()}
      >
        {pending ? INVOICE_REMINDER.sending : INVOICE_REMINDER.send}
      </Button>
      <p className="mt-1 text-xs text-muted">{INVOICE_REMINDER.settingDescription}</p>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
