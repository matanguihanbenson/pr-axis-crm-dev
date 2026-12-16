"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Input";
import { setInvoicePaymentInstructionsAction } from "@/app/(client)/invoices/actions";
import { INVOICE_PAY_INSTRUCTIONS } from "@/lib/invoice-words";

export function InvoicePaymentInstructionsSetting({
  instructions,
  canWrite,
}: {
  instructions: string | null;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [value, setValue] = useState(instructions ?? "");
  const [saved, setSaved] = useState(instructions ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!canWrite || pending) return;
    setError(null);
    setPending(true);
    try {
      const result = await setInvoicePaymentInstructionsAction(value);
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      setSaved(value.trim());
      setValue(value.trim());
      toast.success(INVOICE_PAY_INSTRUCTIONS.saved, INVOICE_PAY_INSTRUCTIONS.savedDetail);
      router.refresh();
    } catch {
      setError(INVOICE_PAY_INSTRUCTIONS.failed);
      toast.error("Not saved", INVOICE_PAY_INSTRUCTIONS.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={INVOICE_PAY_INSTRUCTIONS.label}
        description={INVOICE_PAY_INSTRUCTIONS.helper}
      />
      <CardBody className="space-y-3 border-t border-hairline">
        {canWrite ? (
          <>
            <Textarea
              label={INVOICE_PAY_INSTRUCTIONS.label}
              isLabelHidden
              value={value}
              maxLength={1000}
              rows={3}
              onChange={(event) => setValue(event.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="min-h-11 sm:min-h-0"
                disabled={pending || value.trim() === saved.trim()}
                isLoading={pending}
                onClick={() => void save()}
              >
                {pending ? INVOICE_PAY_INSTRUCTIONS.saving : INVOICE_PAY_INSTRUCTIONS.save}
              </Button>
            </div>
          </>
        ) : (
          <p className="whitespace-pre-line text-sm text-muted wrap-anywhere">
            {instructions ?? INVOICE_PAY_INSTRUCTIONS.notSet}
          </p>
        )}
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
