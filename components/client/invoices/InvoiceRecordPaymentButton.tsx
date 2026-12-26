"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { useToast } from "@/components/shared/useToast";
import { LOADING_TOAST_DELAY_MS } from "@/components/shared/useOptimisticSave";
import { Modal } from "@/components/shared/Modal";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { recordInvoicePaymentAction } from "@/app/(client)/invoices/actions";
import {
  INVOICE_PAYMENT,
  INVOICE_PAYMENT_METHODS,
  invoiceAmountInputWords,
  invoiceMoneyWords,
  normalizeInvoicePaymentMethod,
  parseInvoicePaymentAmount,
  type CustomerInvoiceState,
  type InvoicePaymentMethod,
} from "@/lib/invoice-words";

/**
 * Record money the customer paid. The final invoice total and state wait for
 * the server; a refusal leaves the invoice and its payments as they were.
 */
export function InvoiceRecordPaymentButton({
  invoiceId,
  state,
  currency,
  owedCents,
  today,
  canWrite,
  variant = "panel",
}: {
  invoiceId: string;
  state: CustomerInvoiceState;
  currency: string;
  owedCents: number;
  today: string;
  canWrite: boolean;
  /** "row" is the compact press for a list row; it opens the same dialog. */
  variant?: "panel" | "row";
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

  const canRecord = canWrite && (state === "draft" || state === "sent") && owedCents > 0;
  if (!canRecord) return null;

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
    let loadingId: string | undefined;
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      loadingId = toast.show({
        type: "loading",
        title: INVOICE_PAYMENT.recordingToast,
        duration: null,
      });
      if (loadingId) loadingIds.current.add(loadingId);
    }, LOADING_TOAST_DELAY_MS);
    timers.current.add(timer);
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
      window.clearTimeout(timer);
      timers.current.delete(timer);
      if (loadingId) {
        loadingIds.current.delete(loadingId);
        toast.dismiss(loadingId);
      }
      setPending(false);
    }
  }

  const dialog = (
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
  );

  if (variant === "row") {
    return (
      <>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="min-h-11"
          onClick={openDialog}
        >
          {INVOICE_PAYMENT.press}
        </Button>
        {dialog}
      </>
    );
  }

  return (
    <div>
      <Button type="button" size="sm" variant="secondary" onClick={openDialog}>
        {INVOICE_PAYMENT.press}
      </Button>
      <p className="mt-1 text-xs text-muted">{INVOICE_PAYMENT.description}</p>
      {dialog}
    </div>
  );
}
