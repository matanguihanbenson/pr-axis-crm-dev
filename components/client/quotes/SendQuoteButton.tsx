"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { LOADING_TOAST_DELAY_MS } from "@/components/shared/useOptimisticSave";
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
  const locked = useRef(false);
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

  if (!canWrite) return null;

  if (closed) {
    return <p className="text-sm text-muted">{closed}</p>;
  }

  async function run(newLink: boolean) {
    if (locked.current) return;
    locked.current = true;
    setError(null);
    setPending(newLink ? "new" : "send");
    let loadingId: string | undefined;
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      loadingId = toast.show({ type: "loading", title: QUOTE_SEND.sending, duration: null });
      if (loadingId) loadingIds.current.add(loadingId);
    }, LOADING_TOAST_DELAY_MS);
    timers.current.add(timer);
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
    } catch {
      setError(QUOTE_SEND.failed);
      toast.error("Not sent", QUOTE_SEND.failed);
    } finally {
      window.clearTimeout(timer);
      timers.current.delete(timer);
      if (loadingId) {
        loadingIds.current.delete(loadingId);
        toast.dismiss(loadingId);
      }
      locked.current = false;
      setPending(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={() => run(false)}
          disabled={pending !== null}
          isLoading={pending === "send"}
        >
          {pending === "send" ? "Sending" : sent ? QUOTE_SEND.again : QUOTE_SEND.press}
        </Button>
        {hasLiveLink ? (
          <Button
            variant="secondary"
            onClick={() => run(true)}
            disabled={pending !== null}
            isLoading={pending === "new"}
          >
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
