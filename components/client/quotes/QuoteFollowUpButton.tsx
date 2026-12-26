"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { chaseQuoteAction } from "@/app/(client)/quotes/actions";
import { QUOTE_FOLLOW_UP } from "@/lib/quotes-words";

/**
 * The quote's own follow-up dialog. It previews the plain text the chase mail
 * will send, then sends through the existing chase path so the message lands in
 * the quote history. The row stays unchanged until the server confirms.
 */
export function QuoteFollowUpButton({
  quoteId,
  subject,
  body,
}: {
  quoteId: string;
  subject: string;
  body: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function openDialog() {
    setError(null);
    setOpen(true);
  }

  async function send() {
    setError(null);
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: QUOTE_FOLLOW_UP.sending,
      duration: null,
    });
    try {
      const result = await chaseQuoteAction(quoteId);
      if (loadingId) toast.dismiss(loadingId);
      if (result.error) {
        setError(result.error);
        toast.error(QUOTE_FOLLOW_UP.notSent, result.error);
        return;
      }
      setOpen(false);
      toast.success(QUOTE_FOLLOW_UP.sent);
      router.refresh();
    } catch {
      if (loadingId) toast.dismiss(loadingId);
      setError(QUOTE_FOLLOW_UP.failed);
      toast.error(QUOTE_FOLLOW_UP.notSent, QUOTE_FOLLOW_UP.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="min-h-11"
        disabled={pending}
        isLoading={pending}
        onClick={openDialog}
      >
        {QUOTE_FOLLOW_UP.press}
      </Button>
      {error ? (
        <p role="alert" className="max-w-full text-xs text-danger wrap-anywhere">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={open}
        title={QUOTE_FOLLOW_UP.dialogTitle}
        description={QUOTE_FOLLOW_UP.dialogDescription}
        confirmLabel={QUOTE_FOLLOW_UP.send}
        destructive={false}
        confirmDisabled={pending}
        onConfirm={send}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
      >
        <div className="space-y-2 text-sm">
          <p className="font-medium text-ink">{subject}</p>
          <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-[4px] border border-hairline bg-surface-2 p-3 text-xs text-ink">
            {body}
          </pre>
        </div>
      </ConfirmDialog>
    </div>
  );
}
