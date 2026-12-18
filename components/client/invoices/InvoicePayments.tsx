"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { useToast } from "@/components/shared/useToast";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Modal } from "@/components/shared/Modal";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import {
  recordInvoicePaymentAction,
  removeInvoicePaymentAction,
} from "@/app/(client)/invoices/actions";
import type { CustomerInvoicePayment } from "@/lib/db/customer-invoices";
import {
  INVOICE_PAYMENT,
  INVOICE_PAYMENT_METHODS,
  INVOICE_STATE,
  invoiceAmountInputWords,
  invoiceBalanceWords,
  invoiceMoneyWords,
  invoicePaidByHand,
  invoiceTotalWords,
  normalizeInvoicePaymentMethod,
  parseInvoicePaymentAmount,
  type CustomerInvoiceState,
  type InvoicePaymentMethod,
} from "@/lib/invoice-words";
import { formatDate } from "@/lib/utils/format";

/**
 * The payment history and the two presses around it: record money that came
 * in, and remove a payment recorded by mistake. The app records what the owner
 * tells it; it does not take money.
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
  today,
}: {
  invoiceId: string;
  state: CustomerInvoiceState;
  currency: string;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  paidByPayments: boolean;
  payments: CustomerInvoicePayment[];
  canWrite: boolean;
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(invoiceAmountInputWords(owedCents));
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState<InvoicePaymentMethod>("bank_transfer");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmPayment, setConfirmPayment] = useState<CustomerInvoicePayment | null>(null);

  const paidByHand = invoicePaidByHand(state, payments.length);
  const canRecord = canWrite && (state === "draft" || state === "sent") && owedCents > 0;
  const canRemove = canWrite && state !== "void";

  function openDialog() {
    setAmount(invoiceAmountInputWords(owedCents));
    setPaidOn(today);
    setMethod("bank_transfer");
    setNote("");
    setError(null);
    setOpen(true);
  }

  async function save() {
    setError(null);
    const parsed = parseInvoicePaymentAmount(amount, owedCents, currency);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) {
      setError(INVOICE_PAYMENT.badDay);
      return;
    }
    const chosenMethod = normalizeInvoicePaymentMethod(method);
    if (!chosenMethod) {
      setError(INVOICE_PAYMENT.badMethod);
      return;
    }
    if (note.length > 2000) {
      setError(INVOICE_PAYMENT.badNote);
      return;
    }

    setPending(true);
    try {
      const result = await recordInvoicePaymentAction(invoiceId, {
        amount,
        paidOn,
        method: chosenMethod,
        note: note.trim() ? note.trim() : null,
      });
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success(INVOICE_PAYMENT.saved, INVOICE_PAYMENT.savedDetail);
      setOpen(false);
      router.refresh();
    } catch {
      setError(INVOICE_PAYMENT.failed);
      toast.error("Not saved", INVOICE_PAYMENT.failed);
    } finally {
      setPending(false);
    }
  }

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

  async function removePayment(payment: CustomerInvoicePayment) {
    setError(null);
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
    }
  }

  return (
    <section className="space-y-3 border-t border-hairline pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{INVOICE_PAYMENT.paymentsTitle}</h2>
        {canRecord ? (
          <Button type="button" size="sm" variant="secondary" onClick={openDialog}>
            {INVOICE_PAYMENT.press}
          </Button>
        ) : null}
      </div>

      <p className="text-sm font-medium tabular-nums text-ink">
        {invoiceBalanceWords(paidCents, totalCents, owedCents, currency, paidByHand)}
      </p>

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
                  {formatDate(payment.paidOn, "UTC")}
                </p>
                {payment.note ? (
                  <p className="text-xs text-muted wrap-anywhere">{payment.note}</p>
                ) : null}
              </div>
              {canRemove ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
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

      <Modal
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title={INVOICE_PAYMENT.title}
        description={INVOICE_PAYMENT.description}
        width="30rem"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => void save()}
              disabled={pending}
              isLoading={pending}
            >
              {pending ? INVOICE_PAYMENT.saving : INVOICE_PAYMENT.save}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label={INVOICE_PAYMENT.amount}
            hint={INVOICE_PAYMENT.amountHint(invoiceMoneyWords(owedCents, currency))}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
          />
          <DateInput
            label={INVOICE_PAYMENT.day}
            value={(paidOn || undefined) as ISODateString | undefined}
            onChange={(value) => setPaidOn(value ?? "")}
          />
          <Select
            label={INVOICE_PAYMENT.method}
            value={method}
            options={INVOICE_PAYMENT_METHODS.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
            onChange={(value) => setMethod(value as InvoicePaymentMethod)}
          />
          <Textarea
            label={INVOICE_PAYMENT.note}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
          />
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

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
