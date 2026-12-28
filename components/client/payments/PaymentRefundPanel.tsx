"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { LOADING_TOAST_DELAY_MS } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import {
  markPaymentRefundedAction,
  undoPaymentRefundAction,
} from "@/app/(client)/payments/actions";
import type { PaymentRefundRow } from "@/lib/db/customer-payment-refunds";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { PAYMENT_REFUND } from "@/lib/payment-refund-words";
import { formatDate } from "@/lib/utils/format";

/**
 * The refund mark and its two presses. A press shows at once, a loading toast
 * says what is running, the success toast waits for the server, and a failure
 * puts the mark back and says plainly that it did not save.
 */
export function PaymentRefundPanel({
  payment,
  refundsOff,
  canRefund,
  today,
}: {
  payment: PaymentRefundRow;
  refundsOff: boolean;
  canRefund: boolean;
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [refundedOn, setRefundedOn] = useState<string | null>(payment.refundedOn);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [day, setDay] = useState(today);
  const [reason, setReason] = useState("");
  const timers = useRef(new Set<number>());
  const loading = useRef<Set<string>>(new Set());

  useEffect(() => {
    const activeTimers = timers.current;
    const activeIds = loading.current;
    return () => {
      for (const timer of activeTimers) window.clearTimeout(timer);
      for (const id of activeIds) toast.dismiss(id);
      activeTimers.clear();
      activeIds.clear();
    };
  }, [toast]);

  function startLoading(words: string) {
    let loadingId: string | undefined;
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      loadingId = toast.show({ type: "loading", title: words, duration: null });
      if (loadingId) loading.current.add(loadingId);
    }, LOADING_TOAST_DELAY_MS);
    timers.current.add(timer);
    return () => {
      window.clearTimeout(timer);
      timers.current.delete(timer);
      if (loadingId) {
        loading.current.delete(loadingId);
        toast.dismiss(loadingId);
      }
    };
  }

  const amountWords = invoiceMoneyWords(payment.amountCents, payment.currency);
  const client = payment.clientName ?? "No client";

  async function mark() {
    setError(null);
    setPending(true);
    const previous = refundedOn;
    setRefundedOn(day);
    const stop = startLoading(PAYMENT_REFUND.marking);
    try {
      const result = await markPaymentRefundedAction(payment.id, {
        day,
        reason: reason.trim() || null,
      });
      if (result.error) {
        setRefundedOn(previous);
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success(PAYMENT_REFUND.marked, PAYMENT_REFUND.markedDetail);
      router.refresh();
    } catch {
      setRefundedOn(previous);
      setError(PAYMENT_REFUND.markFailed);
      toast.error("Not saved", PAYMENT_REFUND.markFailed);
    } finally {
      stop();
      setPending(false);
    }
  }

  async function undo() {
    setError(null);
    setPending(true);
    const previous = refundedOn;
    setRefundedOn(null);
    const stop = startLoading(PAYMENT_REFUND.undoing);
    try {
      const result = await undoPaymentRefundAction(payment.id);
      if (result.error) {
        setRefundedOn(previous);
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success(PAYMENT_REFUND.undone, PAYMENT_REFUND.undoneDetail);
      router.refresh();
    } catch {
      setRefundedOn(previous);
      setError(PAYMENT_REFUND.undoFailed);
      toast.error("Not saved", PAYMENT_REFUND.undoFailed);
    } finally {
      stop();
      setPending(false);
    }
  }

  return (
    <section className="space-y-3 border-t border-hairline pt-3">
      {refundedOn ? (
        <p className="text-sm font-medium text-ink" role="status">
          {PAYMENT_REFUND.refundedOn(formatDate(refundedOn, "UTC"))}
        </p>
      ) : null}
      {refundedOn && payment.refundReason ? (
        <p className="text-xs text-muted wrap-anywhere">
          {PAYMENT_REFUND.reasonLine(payment.refundReason)}
        </p>
      ) : null}

      {canRefund ? (
        refundsOff ? (
          <div className="space-y-2">
            <Button type="button" size="sm" variant="secondary" disabled>
              {PAYMENT_REFUND.mark}
            </Button>
            <p role="status" className="text-xs text-muted">
              {PAYMENT_REFUND.off}
            </p>
          </div>
        ) : refundedOn ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            isLoading={pending && undoing}
            disabled={pending}
            onClick={() => {
              setAsking(false);
              setUndoing(true);
            }}
          >
            {PAYMENT_REFUND.undo}
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            isLoading={pending && !undoing}
            disabled={pending}
            onClick={() => {
              setDay(today);
              setUndoing(false);
              setAsking(true);
            }}
          >
            {PAYMENT_REFUND.mark}
          </Button>
        )
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={asking}
        title={PAYMENT_REFUND.markTitle}
        description={PAYMENT_REFUND.markDescription(amountWords, client)}
        confirmLabel={PAYMENT_REFUND.confirmMark}
        onConfirm={mark}
        onClose={() => setAsking(false)}
      >
        <label className="block space-y-1">
          <span className="text-xs font-medium text-ink">{PAYMENT_REFUND.date}</span>
          <input
            type="date"
            value={day}
            onChange={(event) => setDay(event.target.value)}
            className="min-h-11 w-full rounded-control border border-hairline bg-surface px-3 text-sm text-ink"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-ink">{PAYMENT_REFUND.reason}</span>
          <textarea
            value={reason}
            maxLength={500}
            rows={2}
            onChange={(event) => setReason(event.target.value)}
            className="w-full rounded-control border border-hairline bg-surface px-3 py-2 text-sm text-ink"
          />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        open={undoing}
        title={PAYMENT_REFUND.undoTitle}
        description={PAYMENT_REFUND.undoDescription}
        confirmLabel={PAYMENT_REFUND.confirmUndo}
        onConfirm={undo}
        onClose={() => setUndoing(false)}
      />
    </section>
  );
}
