"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { markQuoteAction } from "@/app/(client)/quotes/actions";
import { QUOTE_STATUS_SENTENCE, type QuoteStatus } from "@/lib/quotes-words";

const STEPS: Array<{ status: "sent" | "accepted" | "declined"; label: string }> = [
  { status: "sent", label: "Mark sent" },
  { status: "accepted", label: "Mark accepted" },
  { status: "declined", label: "Mark declined" },
];

/** One press per state. Each press writes the status and the day it happened. */
export function QuoteStatusButtons({
  quoteId,
  status,
  canWrite,
}: {
  quoteId: string;
  status: QuoteStatus;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function mark(next: "sent" | "accepted" | "declined") {
    setError(null);
    setPending(next);
    try {
      const result = await markQuoteAction(quoteId, next);
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success(QUOTE_STATUS_SENTENCE[next]);
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  if (!canWrite) return null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {STEPS.map((step) => (
          <Button
            key={step.status}
            size="sm"
            variant={step.status === status ? "primary" : "secondary"}
            onClick={() => mark(step.status)}
            disabled={pending !== null || step.status === status}
          >
            {pending === step.status ? "Saving" : step.label}
          </Button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
