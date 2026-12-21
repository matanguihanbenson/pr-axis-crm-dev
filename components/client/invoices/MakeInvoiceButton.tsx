"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { makeInvoiceFromQuoteAction } from "@/app/(client)/invoices/actions";
import { INVOICE_MAKE } from "@/lib/invoice-words";

/**
 * One press turns a quote into a draft invoice and opens it. A sent quote asks
 * first because the customer has not accepted it yet. The quote itself does
 * not change, and a quote has only one invoice.
 */
export function MakeInvoiceButton({
  quoteId,
  needsConfirm = false,
}: {
  quoteId: string;
  needsConfirm?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);

  async function make() {
    if (locked.current) return;
    locked.current = true;
    setError(null);
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: INVOICE_MAKE.loading,
      duration: null,
    });
    try {
      const result = await makeInvoiceFromQuoteAction(quoteId);
      if (result.existing && result.id) {
        toast.info(
          INVOICE_MAKE.existing,
          result.number ? `${result.number} is already open.` : undefined,
        );
        router.push(`/invoices/${result.id}`);
        return;
      }
      if (result.error || !result.id) {
        const message = result.error ?? INVOICE_MAKE.failed;
        setError(message);
        toast.error("Not made", message);
        return;
      }
      toast.success(
        INVOICE_MAKE.toast,
        result.number ? `${result.number} is open as a draft.` : INVOICE_MAKE.detail,
      );
      router.push(`/invoices/${result.id}`);
    } catch {
      setError(INVOICE_MAKE.failed);
      toast.error("Not made", INVOICE_MAKE.failed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      locked.current = false;
      setPending(false);
    }
  }

  function press() {
    setError(null);
    if (needsConfirm) {
      setOpen(true);
      return;
    }
    void make();
  }

  return (
    <>
      <div className="flex flex-col items-start gap-1">
        <Button
          type="button"
          size="sm"
          variant="primary"
          className="min-h-11"
          icon={<ReceiptText className="size-4" aria-hidden />}
          disabled={pending}
          isLoading={pending}
          onClick={press}
        >
          {pending ? INVOICE_MAKE.making : INVOICE_MAKE.press}
        </Button>
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </div>

      <ConfirmDialog
        open={open}
        title={INVOICE_MAKE.confirmTitle}
        description={INVOICE_MAKE.confirm}
        confirmLabel={INVOICE_MAKE.confirmPress}
        destructive={false}
        confirmDisabled={pending}
        onConfirm={async () => {
          setOpen(false);
          await make();
        }}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
      />
    </>
  );
}
