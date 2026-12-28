"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { sendInvoiceReceiptAction } from "@/app/(client)/invoices/actions";
import {
  INVOICE_RECEIPT,
  canSendReceipt,
  receiptConfirmText,
  receiptSentDetail,
} from "@/lib/invoice-receipt";
import type { CustomerInvoiceState } from "@/lib/invoice-words";

/**
 * Send the one receipt for a paid invoice. The confirm names the client email;
 * the success toast and the new history row wait for the server, and a refusal
 * says nothing was sent and leaves the invoice as it was.
 */
export function SendReceiptButton({
  invoiceId,
  invoiceNumber,
  state,
  contactId,
  contactEmail,
  canWrite,
}: {
  invoiceId: string;
  invoiceNumber: string;
  state: CustomerInvoiceState;
  contactId: string | null;
  contactEmail: string | null;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canSendReceipt(state, canWrite)) return null;

  const email = contactEmail?.trim() || null;
  const contactHref = contactId ? `/contacts/${contactId}` : null;

  function openDialog() {
    setError(null);
    setOpen(true);
  }

  async function sendReceipt() {
    if (!email) return;
    setError(null);
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: INVOICE_RECEIPT.sendingToast,
      duration: null,
    });
    try {
      const result = await sendInvoiceReceiptAction(invoiceId);
      if (result.error) {
        setError(result.error);
        toast.error(INVOICE_RECEIPT.notSent, result.error);
        return;
      }
      toast.success(INVOICE_RECEIPT.sent, receiptSentDetail(result.toEmail ?? email));
      setOpen(false);
      router.refresh();
    } catch {
      setError(INVOICE_RECEIPT.failed);
      toast.error(INVOICE_RECEIPT.notSent, INVOICE_RECEIPT.failed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="min-h-11"
        disabled={pending}
        isLoading={pending}
        onClick={openDialog}
      >
        {pending ? INVOICE_RECEIPT.sending : INVOICE_RECEIPT.press}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={open}
        title={INVOICE_RECEIPT.title}
        description={
          email ? receiptConfirmText(invoiceNumber, email) : INVOICE_RECEIPT.noEmail
        }
        confirmLabel={INVOICE_RECEIPT.confirmLabel}
        destructive={false}
        confirmDisabled={!email || pending}
        onConfirm={() => {
          if (!email) return;
          setOpen(false);
          void sendReceipt();
        }}
        onClose={() => setOpen(false)}
      >
        {!email && contactHref ? (
          <Link
            href={contactHref}
            className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline"
          >
            {INVOICE_RECEIPT.openContact}
          </Link>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
