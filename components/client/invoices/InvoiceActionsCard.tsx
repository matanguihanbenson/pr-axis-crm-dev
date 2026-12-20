import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InvoiceStateButtons } from "@/components/client/invoices/InvoiceStateButtons";
import { InvoiceRecordPaymentButton } from "@/components/client/invoices/InvoiceRecordPaymentButton";
import { InvoiceReminderSendButton } from "@/components/client/invoices/InvoiceReminderSendButton";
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
  state,
  stateWords,
  canWrite,
  currency,
  owedCents,
  today,
  canRemind,
}: {
  invoiceId: string;
  state: CustomerInvoiceState;
  stateWords: string;
  canWrite: boolean;
  currency: string;
  owedCents: number;
  today: string;
  canRemind: boolean;
}) {
  return (
    <Card>
      <CardHeader title={INVOICE_ACTIONS.title} description={INVOICE_ACTIONS.description} />
      <CardBody className="space-y-4 border-t border-hairline">
        {canWrite ? (
          <>
            <InvoiceStateButtons invoiceId={invoiceId} state={state} />
            <div className="grid gap-4 border-t border-hairline pt-4 sm:grid-cols-2">
              <InvoiceRecordPaymentButton
                invoiceId={invoiceId}
                state={state}
                currency={currency}
                owedCents={owedCents}
                today={today}
                canWrite={canWrite}
              />
              <InvoiceReminderSendButton
                invoiceId={invoiceId}
                canWrite={canWrite}
                canRemind={canRemind}
              />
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
