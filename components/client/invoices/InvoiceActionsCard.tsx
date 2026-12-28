import type { ReactNode } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { CopyClientLinkButton } from "@/components/client/quotes/CopyClientLinkButton";
import { InvoiceStateButtons } from "@/components/client/invoices/InvoiceStateButtons";
import { InvoiceRecordPaymentButton } from "@/components/client/invoices/InvoiceRecordPaymentButton";
import { InvoiceReminderSendButton } from "@/components/client/invoices/InvoiceReminderSendButton";
import { SendReceiptButton } from "@/components/client/invoices/SendReceiptButton";
import { CopyReminderButton } from "@/components/client/reminders/CopyReminderButton";
import {
  INVOICE_ACTIONS,
  INVOICE_PAYMENT_NOTE,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";

/**
 * Every invoice action in one card. Write actions follow the same owner-only
 * rule as the server actions; staff reads the state line and no presses.
 */
export function InvoiceActionsCard({
  invoiceId,
  invoiceNumber,
  state,
  stateWords,
  canWrite,
  currency,
  owedCents,
  today,
  scheduledAt,
  scheduledLine,
  scheduledLate,
  canRemind,
  contactId,
  contactEmail,
  timeZone,
  clientLink,
  copyAction,
  reminderText,
  deleteAction,
}: {
  invoiceId: string;
  invoiceNumber: string;
  state: CustomerInvoiceState;
  stateWords: string;
  canWrite: boolean;
  currency: string;
  owedCents: number;
  today: string;
  scheduledAt: string | null;
  scheduledLine: string | null;
  scheduledLate: boolean;
  canRemind: boolean;
  contactId: string | null;
  contactEmail: string | null;
  timeZone: string;
  clientLink?: string | null;
  copyAction?: ReactNode;
  reminderText?: string | null;
  deleteAction?: ReactNode;
}) {
  const copyControl =
    copyAction ?? (clientLink ? <CopyClientLinkButton value={clientLink} /> : null);
  return (
    <Card>
      <CardHeader title={INVOICE_ACTIONS.title} description={INVOICE_ACTIONS.description} />
      <CardBody className="space-y-4 border-t border-hairline">
        {copyControl || deleteAction ? (
          <div className="flex flex-wrap items-center gap-2">
            {copyControl}
            {deleteAction}
          </div>
        ) : null}
        {canWrite ? (
          <>
            <InvoiceStateButtons
              invoiceId={invoiceId}
              state={state}
              today={today}
              scheduledAt={scheduledAt}
              scheduledLine={scheduledLine}
              scheduledLate={scheduledLate}
            />
            <div className="grid gap-4 border-t border-hairline pt-4">
              <InvoiceRecordPaymentButton
                invoiceId={invoiceId}
                state={state}
                currency={currency}
                owedCents={owedCents}
                today={today}
                canWrite={canWrite}
              />
              <div className="min-w-0 space-y-2">
                <InvoiceReminderSendButton
                  invoiceId={invoiceId}
                  canWrite={canWrite}
                  canRemind={canRemind}
                  contactId={contactId}
                  contactEmail={contactEmail}
                  currency={currency}
                  owedCents={owedCents}
                  timeZone={timeZone}
                />
                {reminderText ? <CopyReminderButton message={reminderText} /> : null}
              </div>
              {state === "paid" ? (
                <SendReceiptButton
                  invoiceId={invoiceId}
                  invoiceNumber={invoiceNumber}
                  state={state}
                  contactId={contactId}
                  contactEmail={contactEmail}
                  canWrite={canWrite}
                />
              ) : null}
            </div>
            <p className="border-t border-hairline pt-3 text-xs text-muted">
              {INVOICE_PAYMENT_NOTE}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">{stateWords}</p>
        )}
      </CardBody>
    </Card>
  );
}
