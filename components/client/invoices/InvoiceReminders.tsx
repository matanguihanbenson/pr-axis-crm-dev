"use client";

import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useInvoiceReminderContext } from "@/components/client/invoices/InvoiceReminderProvider";
import type { InvoiceReminderLogRow } from "@/lib/db/customer-invoice-reminders";
import { INVOICE_REMINDER, reminderHistoryRows } from "@/lib/invoice-reminders";
import { formatDateTime } from "@/lib/utils/format";

export function InvoiceReminders({
  reminders,
  lastSentAt,
  timeZone,
}: {
  reminders: InvoiceReminderLogRow[];
  sentCount?: number;
  lastSentAt: string | null;
  timeZone: string;
}) {
  const context = useInvoiceReminderContext();
  const items = context?.reminders ?? reminders;
  const latestSentAt =
    reminderHistoryRows(items, 1)[0]?.sentAt ?? lastSentAt ?? null;
  const history = reminderHistoryRows(items, INVOICE_REMINDER.historyLimit);

  return (
    <Card>
      <CardHeader title={INVOICE_REMINDER.logTitle} />
      <CardBody className="space-y-3 border-t border-hairline">
        {items.length === 0 && !latestSentAt ? (
          <p className="text-xs text-muted">{INVOICE_REMINDER.empty}</p>
        ) : (
          <>
            {latestSentAt ? (
              <p className="text-xs tabular-nums text-muted">
                {INVOICE_REMINDER.lastSent(formatDateTime(latestSentAt, timeZone))}
              </p>
            ) : null}
            {history.length > 0 ? (
              <ul className="space-y-1">
                {history.map((reminder) => (
                  <li key={reminder.id} className="text-xs text-muted wrap-anywhere">
                    {formatDateTime(reminder.sentAt, timeZone)} · {reminder.stageWords}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
