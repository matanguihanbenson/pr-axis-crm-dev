"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QuoteAnswerPanel, type QuoteAnswerChoice, type QuoteAnswerStep } from "@/components/quote/QuoteAnswerPanel";
import { answerQuoteAction } from "@/app/q/[token]/actions";
import { QUOTE_CUSTOMER } from "@/lib/quotes-words";

/**
 * The customer's two choices. Accept asks for a name and a signature first, and
 * the server action alone decides the saved status.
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
  const [signerName, setSignerName] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [saved, setSaved] = useState<QuoteAnswerChoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(next: QuoteAnswerChoice) {
    setError(null);
    setStep("sending");
    try {
      const result =
        next === "accepted"
          ? await answerQuoteAction(token, next, {
              signerName: signerName.trim(),
              signatureImage: signature ?? "",
            })
          : await answerQuoteAction(token, next);
      if (result.error) {
        setError(result.error);
        if (
          result.error === QUOTE_CUSTOMER.nameRequired ||
          result.error === QUOTE_CUSTOMER.signatureRequired
        ) {
          setStep("sign");
          return;
        }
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

  function sign() {
    if (!signerName.trim()) {
      setError(QUOTE_CUSTOMER.nameRequired);
      return;
    }
    if (!signature) {
      setError(QUOTE_CUSTOMER.signatureRequired);
      return;
    }
    setError(null);
    setStep("confirm");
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
        signerName={signerName}
        error={error}
        onChoose={(next) => {
          setError(null);
          setChoice(next);
          setStep(next === "accepted" ? "sign" : "confirm");
        }}
        onSignerName={setSignerName}
        onSignature={setSignature}
        onSign={sign}
        onConfirm={() => {
          if (choice) void submit(choice);
        }}
        onCancel={() => {
          setChoice(null);
          setError(null);
          setStep("choose");
        }}
      />
    </div>
  );
}
