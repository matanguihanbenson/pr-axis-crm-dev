import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { InvoiceReminderLogRow } from "@/lib/db/customer-invoice-reminders";
import { INVOICE_REMINDER, reminderLogWords } from "@/lib/invoice-reminders";
import { formatDateTime } from "@/lib/utils/format";

export function InvoiceReminders({
  reminders,
  sentCount,
  lastSentAt,
  timeZone,
}: {
  reminders: InvoiceReminderLogRow[];
  sentCount: number;
  lastSentAt: string | null;
  timeZone: string;
}) {
  return (
    <Card>
      <CardHeader title={INVOICE_REMINDER.logTitle} />
      <CardBody className="space-y-3 border-t border-hairline">
        {reminders.length === 0 && sentCount === 0 ? (
          <p className="text-xs text-muted">{INVOICE_REMINDER.empty}</p>
        ) : (
          <>
            <div className="space-y-1">
              <p className="text-xs tabular-nums text-muted">
                {INVOICE_REMINDER.sentCount(sentCount)}
              </p>
              {lastSentAt ? (
                <p className="text-xs tabular-nums text-muted">
                  {INVOICE_REMINDER.lastSent(formatDateTime(lastSentAt, timeZone))}
                </p>
              ) : null}
            </div>
            {reminders.length > 0 ? (
              <ul className="space-y-1">
                {reminders.map((reminder) => (
                  <li key={reminder.id} className="text-xs text-muted wrap-anywhere">
                    {reminderLogWords(formatDateTime(reminder.sentAt, timeZone), reminder.toEmail)}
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
