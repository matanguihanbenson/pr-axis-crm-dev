"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { copyLinkText } from "@/lib/quote-client-link";
import { CONTACT_STATEMENT } from "@/lib/contact-statement";
import {
  makeStatementLinkAction,
  turnOffStatementLinkAction,
} from "@/app/(client)/contacts/statement-actions";

export function ContactStatementActions({
  contactId,
  initialLink,
  canWrite,
}: {
  contactId: string;
  initialLink: string | null;
  canWrite: boolean;
}) {
  const [href, setHref] = useState<string | null>(initialLink);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [action, setAction] = useState<"copy" | "off" | null>(null);
  const [pending, startTransition] = useTransition();

  function copy() {
    setError(null);
    setNote(null);
    setCopied(false);
    setAction("copy");
    startTransition(async () => {
      try {
        let value = href;
        if (!value) {
          const result = await makeStatementLinkAction(contactId);
          if (result.error || !result.link) {
            setError(result.error ?? CONTACT_STATEMENT.linkFailed);
            return;
          }
          value = result.link;
          setHref(value);
        }
        const ok = await copyLinkText(value);
        if (!ok) {
          setError(CONTACT_STATEMENT.copyFailed);
          return;
        }
        setCopied(true);
        setNote(CONTACT_STATEMENT.copiedLink);
      } catch {
        setError(CONTACT_STATEMENT.linkFailed);
      } finally {
        setAction(null);
      }
    });
  }

  function turnOff() {
    setError(null);
    setNote(null);
    setConfirming(false);
    setAction("off");
    startTransition(async () => {
      try {
        const result = await turnOffStatementLinkAction(contactId);
        if (result.error) {
          setError(result.error);
          return;
        }
        setHref(null);
        setCopied(false);
        setNote(CONTACT_STATEMENT.offDone);
      } catch {
        setError(CONTACT_STATEMENT.offFailed);
      } finally {
        setAction(null);
      }
    });
  }

  return (
    <>
      <div className="flex max-w-full flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          href={`/contacts/${contactId}/statement/pdf`}
          icon={<Download className="size-4" aria-hidden />}
          className="min-h-11"
        >
          {CONTACT_STATEMENT.download}
        </Button>
        {canWrite ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={
                copied ? (
                  <Check className="size-4" aria-hidden />
                ) : (
                  <Copy className="size-4" aria-hidden />
                )
              }
              className="min-h-11"
              disabled={pending}
              onClick={() => copy()}
            >
              {action === "copy"
                ? CONTACT_STATEMENT.copyingLink
                : copied
                  ? CONTACT_STATEMENT.copiedLink
                  : CONTACT_STATEMENT.copyLink}
            </Button>
            {href ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-h-11"
                disabled={pending}
                onClick={() => setConfirming(true)}
              >
                {action === "off"
                  ? CONTACT_STATEMENT.turningOff
                  : CONTACT_STATEMENT.turnOffLink}
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-2 max-w-full text-xs wrap-anywhere text-danger">
          {error}
        </p>
      ) : null}
      {note ? (
        <p role="status" className="mt-2 max-w-full text-xs wrap-anywhere text-muted">
          {note}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirming}
        title={CONTACT_STATEMENT.turnOffTitle}
        description={CONTACT_STATEMENT.turnOffBody}
        confirmLabel={CONTACT_STATEMENT.turnOffConfirm}
        destructive
        onConfirm={turnOff}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
