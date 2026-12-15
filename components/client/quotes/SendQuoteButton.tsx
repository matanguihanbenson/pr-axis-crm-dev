"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { makeNewQuoteLinkAction, sendQuoteAction } from "@/app/(client)/quotes/actions";
import { QUOTE_SEND } from "@/lib/quotes-words";

/**
 * A second send reuses the live link. Only Make a new link replaces it, and a
 * closed quote keeps both presses away.
 */
export function SendQuoteButton({
  quoteId,
  canWrite,
  sent,
  closed,
  hasLiveLink,
}: {
  quoteId: string;
  canWrite: boolean;
  sent: boolean;
  closed: string | null;
  hasLiveLink: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState<"send" | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!canWrite) return null;

  if (closed) {
    return <p className="text-sm text-muted">{closed}</p>;
  }

  async function run(newLink: boolean) {
    setError(null);
    setPending(newLink ? "new" : "send");
    try {
      const result = newLink
        ? await makeNewQuoteLinkAction(quoteId)
        : await sendQuoteAction(quoteId);
      if (result.error) {
        setError(result.error);
        toast.error("Not sent", result.error);
        return;
      }
      toast.success(QUOTE_SEND.sent);
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => run(false)} disabled={pending !== null}>
          {pending === "send" ? "Sending" : sent ? QUOTE_SEND.again : QUOTE_SEND.press}
        </Button>
        {hasLiveLink ? (
          <Button variant="secondary" onClick={() => run(true)} disabled={pending !== null}>
            {pending === "new" ? "Sending" : QUOTE_SEND.newLink}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
