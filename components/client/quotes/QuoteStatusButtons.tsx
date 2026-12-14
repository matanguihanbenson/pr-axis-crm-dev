"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { markQuoteAction } from "@/app/(client)/quotes/actions";
import {
  QUOTE_ANSWERED,
  QUOTE_CUSTOMER,
  QUOTE_STATUS_SENTENCE,
  dateWords,
  type QuoteStatus,
} from "@/lib/quotes-words";

const STEPS: Array<{ status: "sent" | "accepted" | "declined"; label: string }> = [
  { status: "sent", label: "Mark sent" },
  { status: "accepted", label: "Mark accepted" },
  { status: "declined", label: "Mark declined" },
];

/**
 * One press per state. Each press writes the status and the day it happened.
 * An ended quote closes every press, and the customer's own answer closes the
 * two answer presses so an owner cannot overwrite it.
 */
export function QuoteStatusButtons({
  quoteId,
  status,
  canWrite,
  expired,
  validUntil,
  answeredByCustomer,
}: {
  quoteId: string;
  status: QuoteStatus;
  canWrite: boolean;
  expired: boolean;
  validUntil: string | null;
  answeredByCustomer: boolean;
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

  if (expired && validUntil) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted">{QUOTE_CUSTOMER.ended(dateWords(validUntil))}</p>
      </div>
    );
  }

  if (answeredByCustomer) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted">{QUOTE_ANSWERED.customerNote}</p>
      </div>
    );
  }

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
