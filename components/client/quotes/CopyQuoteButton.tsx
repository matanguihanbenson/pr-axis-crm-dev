"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/shared/useToast";
import { rowActionButtonClass } from "@/components/shared/RowActions";
import { copyQuoteAction } from "@/app/(client)/quotes/actions";
import { QUOTE_COPY } from "@/lib/quotes-words";

/**
 * One press writes a new draft copy and opens it, so the owner can change the
 * lines. It needs the same permission as making a quote.
 */
export function CopyQuoteButton({
  quoteId,
  name,
  iconOnly = false,
}: {
  quoteId: string;
  name?: string;
  iconOnly?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);

  async function copy() {
    setPending(true);
    try {
      const result = await copyQuoteAction(quoteId);
      if (result.error || !result.id) {
        toast.error("Not copied", result.error ?? QUOTE_COPY.failed);
        return;
      }
      toast.success(QUOTE_COPY.toast, QUOTE_COPY.detail);
      router.push(`/quotes/${result.id}`);
    } finally {
      setPending(false);
    }
  }

  if (iconOnly) {
    return (
      <Button
        type="button"
        size="sm"
        variant="secondary"
        iconOnly
        icon={<Copy className="size-4" aria-hidden />}
        aria-label={name ? `${QUOTE_COPY.press} ${name}` : QUOTE_COPY.press}
        title={QUOTE_COPY.press}
        disabled={pending}
        isLoading={pending}
        onClick={copy}
        className={rowActionButtonClass()}
      />
    );
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      icon={<Copy className="size-4" aria-hidden />}
      disabled={pending}
      isLoading={pending}
      onClick={copy}
    >
      {QUOTE_COPY.press}
    </Button>
  );
}
