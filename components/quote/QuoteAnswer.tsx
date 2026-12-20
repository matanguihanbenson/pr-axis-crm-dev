"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QuoteAnswerPanel, type QuoteAnswerChoice, type QuoteAnswerStep } from "@/components/quote/QuoteAnswerPanel";
import { answerQuoteAction } from "@/app/q/[token]/actions";
import { QUOTE_CUSTOMER } from "@/lib/quotes-words";

/**
 * The customer's two choices. A choice opens a plain confirm first, and the
 * server action alone decides the saved status.
 */
export function QuoteAnswer({
  token,
  state,
  totalWords,
  businessName,
}: {
  token: string;
  state: "open" | "used" | "ended";
  totalWords: string;
  businessName: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<QuoteAnswerStep>("choose");
  const [choice, setChoice] = useState<QuoteAnswerChoice | null>(null);
  const [saved, setSaved] = useState<QuoteAnswerChoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(next: QuoteAnswerChoice) {
    setError(null);
    setStep("sending");
    try {
      const result = await answerQuoteAction(token, next);
      if (result.error) {
        setError(result.error);
        setStep("choose");
        setChoice(null);
        if (
          result.error === QUOTE_CUSTOMER.used ||
          result.error === QUOTE_CUSTOMER.endedAnswer ||
          result.error === QUOTE_CUSTOMER.invalid
        ) {
          router.refresh();
        }
        return;
      }
      if (result.saved) {
        setSaved(result.saved);
        router.refresh();
        return;
      }
      setError(QUOTE_CUSTOMER.saveFailed);
      setStep("choose");
      setChoice(null);
    } catch {
      setError(QUOTE_CUSTOMER.saveFailed);
      setStep("choose");
      setChoice(null);
    }
  }

  if (saved) {
    return (
      <p role="status" className="mt-5 text-sm text-ink" data-print-hide>
        {QUOTE_CUSTOMER.thanks(businessName)}
      </p>
    );
  }

  if (state !== "open") {
    return error ? (
      <p role="alert" className="mt-5 text-sm text-danger" data-print-hide>
        {error}
      </p>
    ) : null;
  }

  return (
    <div className="mt-5" data-print-hide>
      <QuoteAnswerPanel
        step={step}
        choice={choice}
        totalWords={totalWords}
        error={error}
        onChoose={(next) => {
          setError(null);
          setChoice(next);
          setStep("confirm");
        }}
        onConfirm={() => {
          if (choice) void submit(choice);
        }}
        onCancel={() => {
          setChoice(null);
          setStep("choose");
        }}
      />
    </div>
  );
}
