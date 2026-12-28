"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { LOADING_TOAST_DELAY_MS } from "@/components/shared/useOptimisticSave";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { removeInvoicePaymentAction } from "@/app/(client)/invoices/actions";
import type { CustomerInvoicePayment } from "@/lib/db/customer-invoices";
import {
  INVOICE_PAYMENT,
  INVOICE_STATE,
  invoiceBalanceWords,
  invoiceMoneyWords,
  invoicePaidByHand,
  invoiceTotalWords,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import { PAYMENT_REFUND } from "@/lib/payment-refund-words";
import { formatDate } from "@/lib/utils/format";

type InvoicePaymentRow = CustomerInvoicePayment & { recordedByName?: string | null };

/**
 * The payment history: each payment with its day, amount, method and who
 * recorded it, plus the server balance and still owed. Removing a payment
 * waits for the server and refreshes the state and balance it returns.
 */
export function InvoicePayments({
  invoiceId,
  state,
  currency,
  totalCents,
  paidCents,
  owedCents,
  paidByPayments,
  payments,
  canWrite,
  showMoney,
}: {
  invoiceId: string;
  state: CustomerInvoiceState;
  currency: string;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  paidByPayments: boolean;
  payments: InvoicePaymentRow[];
  canWrite: boolean;
  showMoney: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmPayment, setConfirmPayment] = useState<InvoicePaymentRow | null>(null);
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

  const paidByHand = invoicePaidByHand(state, payments.length);
  const canRemove = canWrite && state !== "void";

  function removalWords(payment: CustomerInvoicePayment): string {
    const amountWords = invoiceMoneyWords(payment.amountCents, currency);
    if (state === "paid" && paidByPayments) {
      const owedAfter = Math.max(totalCents - Math.max(paidCents - payment.amountCents, 0), 0);
      return INVOICE_PAYMENT.removePaidByPayments(
        amountWords,
        invoiceMoneyWords(owedAfter, currency),
      );
    }
    if (state === "paid") {
      return INVOICE_PAYMENT.removePaidByHand(amountWords);
    }
    const owedAfter = Math.max(totalCents - Math.max(paidCents - payment.amountCents, 0), 0);
    return INVOICE_PAYMENT.removeOpen(
      amountWords,
      INVOICE_STATE[state],
      invoiceMoneyWords(owedAfter, currency),
    );
  }

  async function removePayment(payment: InvoicePaymentRow) {
    setError(null);
    setRemovingId(payment.id);
    let loadingId: string | undefined;
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      loadingId = toast.show({
        type: "loading",
        title: INVOICE_PAYMENT.removingToast,
        duration: null,
      });
      if (loadingId) loadingIds.current.add(loadingId);
    }, LOADING_TOAST_DELAY_MS);
    timers.current.add(timer);
    try {
      const result = await removeInvoicePaymentAction(payment.id, invoiceId);
      if (result.error) {
        setError(result.error);
        toast.error("Not removed", result.error);
        return;
      }
      const next = result.state;
      toast.success(
        INVOICE_PAYMENT.removed,
        next === "sent" && state === "paid" && paidByPayments
          ? "The invoice is back to Sent."
          : next
            ? `The invoice stays ${INVOICE_STATE[next]}.`
            : "The payment is gone.",
      );
      router.refresh();
    } catch {
      const message = INVOICE_PAYMENT.removeFailed;
      setError(message);
      toast.error("Not removed", message);
    } finally {
      window.clearTimeout(timer);
      timers.current.delete(timer);
      if (loadingId) {
        loadingIds.current.delete(loadingId);
        toast.dismiss(loadingId);
      }
      setRemovingId(null);
    }
  }

  return (
    <section className="space-y-3 border-t border-hairline pt-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-ink">{INVOICE_PAYMENT.paymentsTitle}</h2>
          <p className="text-xs text-muted">{INVOICE_PAYMENT.paymentsDescription}</p>
        </div>
        <Button href={`/payments?invoice=${invoiceId}`} variant="secondary" size="sm" className="min-h-11">
          View all payments
        </Button>
      </div>

      <p className="text-sm font-medium tabular-nums text-ink">
        {invoiceBalanceWords(paidCents, totalCents, owedCents, currency, paidByHand)}
      </p>

      {showMoney && payments.length > 0 && payments.every((payment) => payment.refundedOn) ? (
        <p role="status" className="text-xs font-medium text-ink">
          {PAYMENT_REFUND.invoiceLine}
        </p>
      ) : null}

      {payments.length === 0 ? (
        <p className="text-xs text-muted">{INVOICE_PAYMENT.empty}</p>
      ) : (
        <ul className="divide-y divide-hairline rounded-control border border-hairline">
          {payments.map((payment) => (
            <li
              key={payment.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium tabular-nums text-ink">
                  {invoiceTotalWords(payment.amountCents, currency)}{" "}
                  <span className="font-normal text-muted">· {payment.methodWords}</span>
                </p>
                <p className="text-xs tabular-nums text-muted">
                  {formatDate(payment.paidOn, "UTC")} ·{" "}
                  {INVOICE_PAYMENT.recordedBy(
                    payment.recordedByName?.trim() || INVOICE_PAYMENT.recorderFallback,
                  )}
                </p>
                {payment.note ? (
                  <p className="text-xs text-muted wrap-anywhere">{payment.note}</p>
                ) : null}
                {showMoney ? (
                  <p className="text-xs text-muted">
                    {payment.refundedOn ? (
                      <>
                        {PAYMENT_REFUND.refundedOn(formatDate(payment.refundedOn, "UTC"))}
                        {" · "}
                      </>
                    ) : null}
                    <a href={`/payments/${payment.id}`} className="underline-offset-2 hover:underline">
                      {PAYMENT_REFUND.open}
                    </a>
                  </p>
                ) : null}
              </div>
              {canRemove ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={removingId !== null}
                  isLoading={removingId === payment.id}
                  onClick={() => setConfirmPayment(payment)}
                >
                  {INVOICE_PAYMENT.remove}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {state === "paid" ? <p className="text-xs text-muted">{INVOICE_PAYMENT.paid}</p> : null}
      {state === "void" ? <p className="text-xs text-muted">{INVOICE_PAYMENT.closed}</p> : null}

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirmPayment !== null}
        title={INVOICE_PAYMENT.removeTitle}
        description={confirmPayment ? removalWords(confirmPayment) : ""}
        confirmLabel={INVOICE_PAYMENT.removeConfirm}
        onConfirm={async () => {
          if (confirmPayment) await removePayment(confirmPayment);
        }}
        onClose={() => setConfirmPayment(null)}
      />
    </section>
  );
}
