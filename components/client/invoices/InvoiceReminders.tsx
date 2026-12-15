"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { sendInvoiceReminderAction } from "@/app/(client)/invoices/actions";
import type { InvoiceReminderLogRow } from "@/lib/db/customer-invoice-reminders";
import { INVOICE_REMINDER, reminderLogWords } from "@/lib/invoice-reminders";
import { formatDateTime } from "@/lib/utils/format";

export function InvoiceReminders({
  invoiceId,
  canWrite,
  canRemind,
  reminders,
}: {
  invoiceId: string;
  canWrite: boolean;
  canRemind: boolean;
  reminders: InvoiceReminderLogRow[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendReminder() {
    setError(null);
    setPending(true);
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
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader title={INVOICE_REMINDER.logTitle} />
      <CardBody className="space-y-3 border-t border-hairline">
        {canWrite && canRemind ? (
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
          </div>
        ) : null}
        {reminders.length === 0 ? (
          <p className="text-xs text-muted">{INVOICE_REMINDER.empty}</p>
        ) : (
          <ul className="space-y-1">
            {reminders.map((reminder) => (
              <li key={reminder.id} className="text-xs text-muted wrap-anywhere">
                {reminderLogWords(formatDateTime(reminder.sentAt, "UTC"), reminder.toEmail)}
              </li>
            ))}
          </ul>
        )}
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
