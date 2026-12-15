"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/shared/useToast";
import { makeInvoiceFromQuoteAction } from "@/app/(client)/invoices/actions";
import { INVOICE_MAKE } from "@/lib/invoice-words";

/**
 * One press turns an accepted quote into a draft invoice and opens it. The
 * quote itself does not change, and the same quote can be invoiced again.
 */
export function MakeInvoiceButton({ quoteId }: { quoteId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);

  async function make() {
    setPending(true);
    try {
      const result = await makeInvoiceFromQuoteAction(quoteId);
      if (result.error || !result.id) {
        toast.error("Not made", result.error ?? INVOICE_MAKE.failed);
        return;
      }
      toast.success(
        INVOICE_MAKE.toast,
        result.number ? `${result.number} is open as a draft.` : INVOICE_MAKE.detail,
      );
      router.push(`/invoices/${result.id}`);
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="primary"
      icon={<ReceiptText className="size-4" aria-hidden />}
      disabled={pending}
      isLoading={pending}
      onClick={make}
    >
      {INVOICE_MAKE.press}
    </Button>
  );
}
