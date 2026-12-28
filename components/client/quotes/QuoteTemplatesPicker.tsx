"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { removeQuoteTemplateAction } from "@/app/(client)/quotes/actions";
import {
  QUOTE_TEMPLATE_COPY,
  type QuoteTemplate,
} from "@/lib/quote-templates";

/**
 * The templates a new quote can start from. Pick one and the quote form opens
 * as a draft with its lines; remove one with a confirm that names it.
 */
export function QuoteTemplatesPicker({ templates }: { templates: QuoteTemplate[] }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState<QuoteTemplate | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!removing) return;
    setError(null);
    setPending(true);
    try {
      const result = await removeQuoteTemplateAction(removing.id);
      if (result.error) {
        setError(result.error);
        toast.error("Not removed", result.error);
        return;
      }
      toast.success(
        QUOTE_TEMPLATE_COPY.removeDone,
        QUOTE_TEMPLATE_COPY.removeDoneDetail(removing.name),
      );
      setRemoving(null);
      router.refresh();
      if (templates.length === 1) setOpen(false);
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
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        {QUOTE_TEMPLATE_COPY.newFrom}
      </Button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={QUOTE_TEMPLATE_COPY.pickTitle}
        width="36rem"
        description={QUOTE_TEMPLATE_COPY.pickBody}
        footer={<Button onClick={() => setOpen(false)}>Close</Button>}
      >
        {templates.length === 0 ? (
          <p className="text-sm text-muted">{QUOTE_TEMPLATE_COPY.pickEmpty}</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {templates.map((template) => (
              <li
                key={template.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink wrap-anywhere">{template.name}</p>
                  <p className="text-xs text-muted">
                    {QUOTE_TEMPLATE_COPY.lineCount(template.lines.length)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    className="min-h-11"
                    onClick={() => router.push(`/quotes/new?template=${template.id}`)}
                  >
                    {QUOTE_TEMPLATE_COPY.use}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="min-h-11"
                    onClick={() => {
                      setError(null);
                      setRemoving(template);
                    }}
                  >
                    {QUOTE_TEMPLATE_COPY.remove}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {error ? (
          <p role="alert" className="text-xs text-muted">
            {error}
          </p>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!removing}
        title={removing ? QUOTE_TEMPLATE_COPY.removeTitle(removing.name) : ""}
        description={QUOTE_TEMPLATE_COPY.removeBody}
        confirmLabel={QUOTE_TEMPLATE_COPY.removePress}
        destructive
        confirmDisabled={pending}
        onConfirm={remove}
        onClose={() => {
          if (!pending) setRemoving(null);
        }}
      />
    </>
  );
}
