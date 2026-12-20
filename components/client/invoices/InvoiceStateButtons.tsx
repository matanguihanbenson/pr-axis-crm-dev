"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { LOADING_TOAST_DELAY_MS } from "@/components/shared/useOptimisticSave";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { markInvoiceStateAction, sendInvoiceAction } from "@/app/(client)/invoices/actions";
import {
  INVOICE_CLOSED,
  INVOICE_PRESS,
  INVOICE_PRESS_LOADING,
  INVOICE_PRESS_NOTE,
  INVOICE_REFUSED,
  INVOICE_SAVED,
  INVOICE_SEND,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";

const STEPS: Array<{ state: "sent" | "paid" | "void"; variant: "primary" | "secondary" | "danger" }> = [
  { state: "sent", variant: "secondary" },
  { state: "paid", variant: "secondary" },
  { state: "void", variant: "danger" },
];

/**
 * One press per state, each with a plain sentence under it. A final money
 * state waits for the server; a refusal leaves the invoice as it was. A paid
 * or void invoice is closed and shows no presses that could change it.
 */
export function InvoiceStateButtons({
  invoiceId,
  state,
}: {
  invoiceId: string;
  state: CustomerInvoiceState;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState<"send" | "sent" | "paid" | "void" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmVoid, setConfirmVoid] = useState(false);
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

  function beginLoading(title: string) {
    let loadingId: string | undefined;
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      loadingId = toast.show({ type: "loading", title, duration: null });
      if (loadingId) loadingIds.current.add(loadingId);
    }, LOADING_TOAST_DELAY_MS);
    timers.current.add(timer);
    return () => {
      window.clearTimeout(timer);
      timers.current.delete(timer);
      if (loadingId) {
        loadingIds.current.delete(loadingId);
        toast.dismiss(loadingId);
      }
    };
  }

  async function send() {
    setError(null);
    setPending("send");
    const stopLoading = beginLoading(INVOICE_SEND.sendingToast);
    try {
      const result = await sendInvoiceAction(invoiceId);
      if (result.error) {
        setError(result.error);
        toast.error("Not sent", result.error);
        return;
      }
      toast.success(INVOICE_SEND.sent);
      router.refresh();
    } catch {
      const message = INVOICE_SEND.failed;
      setError(message);
      toast.error("Not sent", message);
    } finally {
      stopLoading();
      setPending(null);
    }
  }

  async function mark(next: "sent" | "paid" | "void") {
    setError(null);
    setPending(next);
    const stopLoading = beginLoading(INVOICE_PRESS_LOADING[next]);
    try {
      const result = await markInvoiceStateAction(invoiceId, next);
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success(INVOICE_SAVED[next]);
      router.refresh();
    } catch {
      const message = INVOICE_REFUSED.failed;
      setError(message);
      toast.error("Not saved", message);
    } finally {
      stopLoading();
      setPending(null);
    }
  }

  if (state === "paid" || state === "void") {
    return <p className="text-sm text-muted">{INVOICE_CLOSED[state]}</p>;
  }

  return (
    <div className="space-y-4">
      {state === "draft" ? (
        <div>
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={pending !== null}
            isLoading={pending === "send"}
            onClick={() => void send()}
          >
            {pending === "send" ? INVOICE_SEND.sending : INVOICE_SEND.press}
          </Button>
          <p className="mt-1 text-xs text-muted">{INVOICE_SEND.note}</p>
        </div>
      ) : null}
      {STEPS.map((step) => {
        const disabled = pending !== null || step.state === state;
        return (
          <div key={step.state}>
            <Button
              type="button"
              size="sm"
              variant={step.variant}
              disabled={disabled}
              isLoading={pending === step.state}
              onClick={() => {
                if (step.state === "void") {
                  setConfirmVoid(true);
                  return;
                }
                void mark(step.state);
              }}
            >
              {INVOICE_PRESS[step.state]}
            </Button>
            <p className="mt-1 text-xs text-muted">{INVOICE_PRESS_NOTE[step.state]}</p>
          </div>
        );
      })}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={confirmVoid}
        title="Void this invoice?"
        description="Voiding closes the invoice and keeps it in the list. A void invoice cannot go back."
        confirmLabel={INVOICE_PRESS.void}
        onConfirm={() => mark("void")}
        onClose={() => setConfirmVoid(false)}
      />
    </div>
  );
}
