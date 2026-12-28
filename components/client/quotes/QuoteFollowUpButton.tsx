"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { chaseQuoteAction } from "@/app/(client)/quotes/actions";
import { QUOTE_CUSTOMER, QUOTE_FOLLOW_UP, quoteChasedWords } from "@/lib/quotes-words";

/**
 * The quote follow-up, in one place for the quote page and the Follow-ups row.
 * The panel previews the plain text before it sends; the row asks a short
 * confirm that names the quote and the email. Both send through the existing
 * chase path, so the mail, the claim and the quote history are the same.
 */
export function QuoteFollowUpButton({
  quoteId,
  subject,
  body,
  number,
  contactEmail,
  lastChasedAt,
  canRemind,
  today,
  timeZone,
  variant = "panel",
}: {
  quoteId: string;
  subject?: string;
  body?: string;
  number?: string;
  contactEmail?: string | null;
  lastChasedAt?: string | null;
  canRemind?: boolean;
  today?: string;
  timeZone?: string;
  variant?: "panel" | "row";
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<string | null>(null);

  const isRow = variant === "row";
  if (isRow && !canRemind) return null;

  const email = contactEmail?.trim() || null;
  const chasedAt = sentAt ?? lastChasedAt ?? null;
  const chasedLine = chasedAt && today && timeZone ? quoteChasedWords(chasedAt, today, timeZone) : null;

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
      setSentAt(new Date().toISOString());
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
        variant={isRow ? "secondary" : "primary"}
        size="sm"
        className="min-h-11"
        disabled={pending}
        isLoading={pending}
        onClick={openDialog}
      >
        {isRow ? QUOTE_FOLLOW_UP.reminderPress : QUOTE_FOLLOW_UP.press}
      </Button>
      {isRow && chasedLine ? <p className="text-xs text-muted tabular-nums">{chasedLine}</p> : null}
      {error ? (
        <p role="alert" className="max-w-full text-xs text-danger wrap-anywhere">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={open}
        title={isRow ? QUOTE_FOLLOW_UP.reminderTitle : QUOTE_FOLLOW_UP.dialogTitle}
        description={
          isRow
            ? email
              ? QUOTE_FOLLOW_UP.reminderConfirm(number ?? "", email)
              : QUOTE_FOLLOW_UP.reminderNoEmail
            : QUOTE_FOLLOW_UP.dialogDescription
        }
        confirmLabel={isRow ? (email ? QUOTE_CUSTOMER.yes : null) : QUOTE_FOLLOW_UP.send}
        destructive={false}
        confirmDisabled={pending || (isRow && !email)}
        onConfirm={send}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
      >
        {isRow || !subject || !body ? null : (
          <div className="space-y-2 text-sm">
            <p className="font-medium text-ink">{subject}</p>
            <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-[4px] border border-hairline bg-surface-2 p-3 text-xs text-ink">
              {body}
            </pre>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
