"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Landmark } from "lucide-react";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Input";
import { saveHowToPayAction } from "@/app/(client)/settings/actions";
import { INVOICE_PAY_INSTRUCTIONS } from "@/lib/invoice-words";

export function HowToPayCard({
  instructions,
  canEdit,
}: {
  instructions: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [value, setValue] = useState(instructions ?? "");
  const [saved, setSaved] = useState(instructions ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingId = useRef<string | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (loadingId.current) toast.dismiss(loadingId.current);
    };
  }, [toast]);

  function dismissLoading() {
    if (!loadingId.current) return;
    toast.dismiss(loadingId.current);
    loadingId.current = undefined;
  }

  async function save() {
    if (!canEdit || pending) return;
    setError(null);
    setPending(true);
    loadingId.current = toast.show({
      type: "loading",
      title: INVOICE_PAY_INSTRUCTIONS.savingToast,
      duration: null,
    });
    try {
      const result = await saveHowToPayAction(value);
      dismissLoading();
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      const next = value.trim();
      setSaved(next);
      setValue(next);
      toast.success(INVOICE_PAY_INSTRUCTIONS.saved, INVOICE_PAY_INSTRUCTIONS.savedDetail);
      router.refresh();
    } catch {
      dismissLoading();
      setError(INVOICE_PAY_INSTRUCTIONS.failed);
      toast.error("Not saved", INVOICE_PAY_INSTRUCTIONS.failed);
    } finally {
      dismissLoading();
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={INVOICE_PAY_INSTRUCTIONS.label}
        description={INVOICE_PAY_INSTRUCTIONS.helper}
        icon={<Landmark className="size-4" aria-hidden />}
      />
      <CardBody className="space-y-3 border-t border-hairline">
        {canEdit ? (
          <>
            <Textarea
              label={INVOICE_PAY_INSTRUCTIONS.label}
              isLabelHidden
              value={value}
              maxLength={INVOICE_PAY_INSTRUCTIONS.maxLength}
              rows={4}
              placeholder={INVOICE_PAY_INSTRUCTIONS.placeholder}
              hint={INVOICE_PAY_INSTRUCTIONS.hint}
              onChange={(event) => {
                setValue(event.target.value);
                if (error) setError(null);
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="min-h-11"
                disabled={pending || value.trim() === saved.trim()}
                isLoading={pending}
                onClick={() => void save()}
              >
                {pending ? INVOICE_PAY_INSTRUCTIONS.saving : INVOICE_PAY_INSTRUCTIONS.save}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="whitespace-pre-line text-sm text-ink wrap-anywhere">
              {instructions ?? INVOICE_PAY_INSTRUCTIONS.notSet}
            </p>
            <p className="text-xs text-muted">{INVOICE_PAY_INSTRUCTIONS.ownerOnly}</p>
          </>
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
