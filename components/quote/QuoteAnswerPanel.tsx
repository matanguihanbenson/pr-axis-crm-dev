import { Button } from "@/components/ui/Button";
import { SignaturePad } from "@/components/quote/SignaturePad";
import { Input } from "@/components/ui/Input";
import { QUOTE_CUSTOMER } from "@/lib/quotes-words";

export type QuoteAnswerChoice = "accepted" | "declined";
export type QuoteAnswerStep = "choose" | "sign" | "confirm" | "sending";

export function QuoteAnswerPanel({
  step,
  choice,
  totalWords,
  signerName,
  error,
  onChoose,
  onSignerName,
  onSignature,
  onSign,
  onConfirm,
  onCancel,
}: {
  step: QuoteAnswerStep;
  choice: QuoteAnswerChoice | null;
  totalWords: string;
  signerName: string;
  error: string | null;
  onChoose: (choice: QuoteAnswerChoice) => void;
  onSignerName: (value: string) => void;
  onSignature: (value: string | null) => void;
  onSign: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (step === "sending") {
    return (
      <p role="status" className="text-sm text-ink">
        {QUOTE_CUSTOMER.sending}
      </p>
    );
  }

  if (step === "sign" && choice === "accepted") {
    return (
      <div className="space-y-3">
        <p className="text-sm font-medium text-ink">{QUOTE_CUSTOMER.signHeading}</p>
        <Input
          label={QUOTE_CUSTOMER.nameLabel}
          value={signerName}
          maxLength={120}
          onChange={(event) => onSignerName(event.target.value)}
        />
        <SignaturePad typedName={signerName} onChange={onSignature} />
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="primary" className="min-h-11" onClick={onSign}>
            {QUOTE_CUSTOMER.signContinue}
          </Button>
          <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>
            {QUOTE_CUSTOMER.signBack}
          </Button>
        </div>
      </div>
    );
  }

  if (step === "confirm" && choice) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-ink">
          {choice === "accepted"
            ? QUOTE_CUSTOMER.confirmAccept(totalWords)
            : QUOTE_CUSTOMER.confirmDecline}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={choice === "accepted" ? "primary" : "secondary"}
            className="min-h-11"
            onClick={onConfirm}
          >
            {QUOTE_CUSTOMER.yes}
          </Button>
          <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>
            {QUOTE_CUSTOMER.no}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          variant="primary"
          className="min-h-11 w-full"
          onClick={() => onChoose("accepted")}
        >
          {QUOTE_CUSTOMER.accept}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="min-h-11 w-full"
          onClick={() => onChoose("declined")}
        >
          {QUOTE_CUSTOMER.decline}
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
