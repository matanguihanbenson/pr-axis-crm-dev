"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { sendInvoiceReminderAction } from "@/app/(client)/invoices/actions";
import { INVOICE_REMINDER } from "@/lib/invoice-reminders";
import { OWED_REMINDER, remindedToday, reminderAgeWords } from "@/lib/owed-reminders";

/** One reminder for one invoice, with the day it last went out under it. */
export function OwedReminderButton({
  invoiceId,
  today,
  lastReminderDay,
}: {
  invoiceId: string;
  today: string;
  lastReminderDay: string | null;
}) {
  const toast = useToast();
  const router = useRouter();
  const [sentDay, setSentDay] = useState(lastReminderDay);
  const [pending, setPending] = useState(false);
  const isToday = remindedToday(sentDay, today);
  const ageWords = reminderAgeWords(sentDay, today);

  async function send() {
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: INVOICE_REMINDER.sendingToast,
      duration: null,
    });
    try {
      const result = await sendInvoiceReminderAction(invoiceId);
      if (result.error) {
        toast.error(OWED_REMINDER.failedTitle, result.error);
        return;
      }
      setSentDay(result.reminder?.reminderDay ?? today);
      toast.success(INVOICE_REMINDER.sent);
      router.refresh();
    } catch {
      toast.error(OWED_REMINDER.failedTitle, INVOICE_REMINDER.failed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="touch-target min-h-11"
        disabled={pending || isToday}
        isLoading={pending}
        onClick={() => void send()}
      >
        {INVOICE_REMINDER.press}
      </Button>
      {ageWords ? <p className="text-xs text-muted">{ageWords}</p> : null}
    </div>
  );
}
