"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { sendQuoteAction } from "@/app/(client)/quotes/actions";
import { QUOTE_SEND } from "@/lib/quotes-words";

/**
 * One press sends the quote to the person on it. The mail carries one link, and
 * a press after a send replaces the old link with a new one.
 */
export function SendQuoteButton({
  quoteId,
  canWrite,
  sent,
  closed,
}: {
  quoteId: string;
  canWrite: boolean;
  sent: boolean;
  closed: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canWrite) return null;

  if (closed) {
    return <p className="text-sm text-muted">{closed}</p>;
  }

  async function send() {
    setError(null);
    setPending(true);
    try {
      const result = await sendQuoteAction(quoteId);
      if (result.error) {
        setError(result.error);
        toast.error("Not sent", result.error);
        return;
      }
      toast.success(QUOTE_SEND.sent);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button variant="primary" onClick={send} disabled={pending}>
        {pending ? "Sending" : sent ? QUOTE_SEND.again : QUOTE_SEND.press}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
