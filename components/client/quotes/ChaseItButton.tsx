"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { LOADING_TOAST_DELAY_MS } from "@/components/shared/useOptimisticSave";
import { Button } from "@/components/ui/Button";
import { chaseQuoteAction } from "@/app/(client)/quotes/actions";
import { QUOTE_CHASE } from "@/lib/quotes-words";

export function ChaseItButton({ quoteId }: { quoteId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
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

  async function chase() {
    if (locked.current) return;
    locked.current = true;
    setError(null);
    setPending(true);
    let loadingId: string | undefined;
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      loadingId = toast.show({
        type: "loading",
        title: QUOTE_CHASE.chasing,
        duration: null,
      });
      if (loadingId) loadingIds.current.add(loadingId);
    }, LOADING_TOAST_DELAY_MS);
    timers.current.add(timer);
    try {
      const result = await chaseQuoteAction(quoteId);
      if (result.error) {
        setError(result.error);
        toast.error(QUOTE_CHASE.notChased, result.error);
        return;
      }
      toast.success(QUOTE_CHASE.sent);
      router.refresh();
    } catch {
      setError(QUOTE_CHASE.failed);
      toast.error(QUOTE_CHASE.notChased, QUOTE_CHASE.failed);
    } finally {
      window.clearTimeout(timer);
      timers.current.delete(timer);
      if (loadingId) {
        loadingIds.current.delete(loadingId);
        toast.dismiss(loadingId);
      }
      locked.current = false;
      setPending(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <Button
        variant="secondary"
        size="sm"
        onClick={chase}
        disabled={pending}
        isLoading={pending}
        className="min-h-11"
      >
        {pending ? QUOTE_CHASE.chasingShort : QUOTE_CHASE.press}
      </Button>
      {error ? (
        <p role="alert" className="max-w-full text-xs text-danger wrap-anywhere">
          {error}
        </p>
      ) : null}
    </div>
  );
}
