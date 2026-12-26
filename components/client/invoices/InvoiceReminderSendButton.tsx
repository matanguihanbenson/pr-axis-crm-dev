"use client";

import Link from "next/link";
import { useState } from "react";
import { useToast } from "@/components/shared/useToast";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useInvoiceReminderContext } from "@/components/client/invoices/InvoiceReminderProvider";
import { Button } from "@/components/ui/Button";
import { sendInvoiceReminderAction } from "@/app/(client)/invoices/actions";
import { INVOICE_REMINDER, reminderConfirmText } from "@/lib/invoice-reminders";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { formatDateTime } from "@/lib/utils/format";

/**
 * Chase one unpaid invoice by hand. The confirm names the email and what is
 * still owed; the history and last reminder line change after the server
 * confirms the mail provider accepted the message, with no page reload.
 */
export function InvoiceReminderSendButton({
  invoiceId,
  canWrite,
  canRemind,
  contactId,
  contactEmail,
  currency,
  owedCents,
  timeZone,
  variant = "panel",
}: {
  invoiceId: string;
  canWrite: boolean;
  canRemind: boolean;
  contactId: string | null;
  contactEmail: string | null;
  currency: string;
  owedCents: number;
  timeZone: string;
  variant?: "panel" | "row";
}) {
  const toast = useToast();
  const reminderContext = useInvoiceReminderContext();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canWrite || !canRemind) return null;

  const email = contactEmail?.trim() || null;
  const contactHref = contactId ? `/contacts/${contactId}` : null;
  const owedWords = invoiceMoneyWords(owedCents, currency);

  function openDialog() {
    setError(null);
    setOpen(true);
  }

  async function sendReminder() {
    if (!email) return;
    setError(null);
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: INVOICE_REMINDER.sendingToast,
      duration: null,
    });
    try {
      const result = await sendInvoiceReminderAction(invoiceId);
      if (result.error) {
        setError(result.error);
        return;
      }
      const reminder = result.reminder;
      if (reminder) {
        reminderContext?.addReminder(reminder);
        toast.success(
          INVOICE_REMINDER.sentTo(reminder.toEmail),
          formatDateTime(reminder.sentAt, timeZone),
        );
      } else {
        toast.success(
          INVOICE_REMINDER.sentTo(email),
          formatDateTime(new Date().toISOString(), timeZone),
        );
      }
    } catch {
      setError(INVOICE_REMINDER.failed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  const isRow = variant === "row";

  return (
    <div>
      <Button
        type="button"
        size="sm"
        variant={isRow ? "secondary" : "primary"}
        className="min-h-11"
        disabled={pending}
        isLoading={pending}
        onClick={openDialog}
      >
        {pending
          ? INVOICE_REMINDER.sending
          : isRow
            ? INVOICE_REMINDER.press
            : INVOICE_REMINDER.send}
      </Button>
      {isRow ? null : (
        <p className="mt-1 text-xs text-muted">{INVOICE_REMINDER.settingDescription}</p>
      )}
      {error ? (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={open}
        title={INVOICE_REMINDER.send}
        description={
          email
            ? reminderConfirmText(owedWords, email)
            : INVOICE_REMINDER.noEmail
        }
        confirmLabel="Yes"
        destructive={false}
        confirmDisabled={!email || pending}
        onConfirm={() => {
          if (!email) return;
          setOpen(false);
          void sendReminder();
        }}
        onClose={() => setOpen(false)}
      >
        {!email && contactHref ? (
          <Link
            href={contactHref}
            className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline"
          >
            {INVOICE_REMINDER.openContact}
          </Link>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
