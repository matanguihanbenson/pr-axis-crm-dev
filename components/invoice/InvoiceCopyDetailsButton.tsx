"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2, X } from "lucide-react";
import { ToastContext } from "@/components/shared/ToastProvider";
import { LOADING_TOAST_DELAY_MS } from "@/components/shared/useOptimisticSave";
import { Button } from "@/components/ui/Button";
import { INVOICE_PUBLIC } from "@/lib/invoice-words";

type CopyPhase = "idle" | "copying" | "copied" | "failed";

export function InvoiceCopyDetailsButton({ value }: { value: string }) {
  const toast = useContext(ToastContext);
  const [phase, setPhase] = useState<CopyPhase>("idle");
  const resetTimer = useRef<number | null>(null);
  const loadingId = useRef<string | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
      if (loadingId.current) toast?.dismiss(loadingId.current);
    };
  }, [toast]);

  async function copy() {
    if (phase === "copying") return;
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    setPhase("copying");

    let timer: number | undefined;
    timer = window.setTimeout(() => {
      loadingId.current = toast?.show({
        type: "loading",
        title: INVOICE_PUBLIC.copying,
        duration: null,
      });
    }, LOADING_TOAST_DELAY_MS);

    try {
      await navigator.clipboard.writeText(value);
      window.clearTimeout(timer);
      if (loadingId.current) {
        toast?.dismiss(loadingId.current);
        loadingId.current = undefined;
      }
      setPhase("copied");
      toast?.show({
        type: "success",
        title: INVOICE_PUBLIC.copied,
        message: INVOICE_PUBLIC.copiedDetail,
      });
      resetTimer.current = window.setTimeout(() => setPhase("idle"), 2000);
    } catch {
      window.clearTimeout(timer);
      if (loadingId.current) {
        toast?.dismiss(loadingId.current);
        loadingId.current = undefined;
      }
      setPhase("failed");
      toast?.show({
        type: "error",
        title: INVOICE_PUBLIC.copyFailed,
        message: INVOICE_PUBLIC.copyFailedDetail,
      });
      resetTimer.current = window.setTimeout(() => setPhase("idle"), 3000);
    }
  }

  const label =
    phase === "copying"
      ? INVOICE_PUBLIC.copying
      : phase === "copied"
        ? INVOICE_PUBLIC.copied
        : phase === "failed"
          ? INVOICE_PUBLIC.copyFailed
          : INVOICE_PUBLIC.copyDetails;

  const icon =
    phase === "copying" ? (
      <Loader2 className="size-4 animate-spin" aria-hidden />
    ) : phase === "copied" ? (
      <Check className="size-4" aria-hidden />
    ) : phase === "failed" ? (
      <X className="size-4" aria-hidden />
    ) : (
      <Copy className="size-4" aria-hidden />
    );

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      icon={icon}
      disabled={phase === "copying"}
      aria-busy={phase === "copying"}
      className="min-h-11"
      onClick={() => void copy()}
    >
      {label}
    </Button>
  );
}
