"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { copyInvoiceAction } from "@/app/(client)/invoices/actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { INVOICE_COPY } from "@/lib/invoice-copy";

/** Copies an invoice into a fresh draft and opens it. Success shows only after the server confirms. */
export function CopyInvoiceButton({ invoiceId }: { invoiceId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);

  const copy = async () => {
    if (pending) return;
    setPending(true);
    try {
      const result = await copyInvoiceAction(invoiceId);
      if (result.error || !result.id) {
        toast.error(INVOICE_COPY.failed, result.error ?? undefined);
        return;
      }
      toast.success(INVOICE_COPY.toast);
      router.push(`/invoices/${result.id}`);
      router.refresh();
    } catch {
      toast.error(INVOICE_COPY.failed, "Reload the page and try again.");
    } finally {
      setPending(false);
    }
  };

  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={copy}
      disabled={pending}
      aria-busy={pending}
      className="min-h-11"
    >
      {INVOICE_COPY.press}
    </Button>
  );
}
