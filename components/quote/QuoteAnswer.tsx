"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { QUOTE_CUSTOMER } from "@/lib/quotes-words";
import { answerQuoteAction } from "@/app/q/[token]/actions";

/**
 * The customer's two presses. The page shows the answer after the first press,
 * and a second press on the same link writes nothing.
 */
export function QuoteAnswer({ token }: { token: string }) {
  const [pending, setPending] = useState<"accepted" | "declined" | null>(null);
  const [saved, setSaved] = useState<"accepted" | "declined" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(next: "accepted" | "declined") {
    setError(null);
    setPending(next);
    try {
      const result = await answerQuoteAction(token, next);
      if (result.error) {
        setError(result.error);
        return;
      }
      setSaved(result.saved);
    } finally {
      setPending(null);
    }
  }

  if (saved) {
    return (
      <p role="status" className="text-sm text-ink">
        {saved === "accepted" ? QUOTE_CUSTOMER.accepted : QUOTE_CUSTOMER.declined}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => answer("accepted")} disabled={pending !== null}>
          {pending === "accepted" ? "Saving" : QUOTE_CUSTOMER.accept}
        </Button>
        <Button variant="secondary" onClick={() => answer("declined")} disabled={pending !== null}>
          {pending === "declined" ? "Saving" : QUOTE_CUSTOMER.decline}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
