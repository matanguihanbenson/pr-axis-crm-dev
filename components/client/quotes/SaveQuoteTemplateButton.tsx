"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { saveQuoteTemplateAction } from "@/app/(client)/quotes/actions";
import { QUOTE_TEMPLATE_COPY, templateNameProblem } from "@/lib/quote-templates";

/** Keeps a quote's lines as a named template, with no customer, number or date. */
export function SaveQuoteTemplateButton({
  quoteId,
  defaultName,
}: {
  quoteId: string;
  defaultName: string;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function openDialog() {
    setError(null);
    setName(defaultName);
    setOpen(true);
  }

  async function save() {
    const problem = templateNameProblem(name);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setPending(true);
    try {
      const result = await saveQuoteTemplateAction(quoteId, name.trim());
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      setOpen(false);
      toast.success(QUOTE_TEMPLATE_COPY.saved, QUOTE_TEMPLATE_COPY.savedDetail(name.trim()));
    } catch {
      setError(QUOTE_TEMPLATE_COPY.saveFailed);
      toast.error("Not saved", QUOTE_TEMPLATE_COPY.saveFailed);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="min-h-11"
        onClick={openDialog}
      >
        {QUOTE_TEMPLATE_COPY.save}
      </Button>

      <Modal
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title={QUOTE_TEMPLATE_COPY.saveTitle}
        width="32rem"
        description={QUOTE_TEMPLATE_COPY.saveBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save} disabled={pending || !name.trim()}>
              {pending ? "Saving" : QUOTE_TEMPLATE_COPY.savePress}
            </Button>
          </>
        }
      >
        <div className="space-y-2">
          <Input
            label={QUOTE_TEMPLATE_COPY.nameLabel}
            hint={QUOTE_TEMPLATE_COPY.nameHint}
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            error={error ?? undefined}
          />
        </div>
      </Modal>
    </>
  );
}
