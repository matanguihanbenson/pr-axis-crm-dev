"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { CopyClientLinkButton } from "@/components/client/quotes/CopyClientLinkButton";
import { CLIENT_PAGE } from "@/lib/client-page";
import {
  createClientPageLinkAction,
  turnOffClientPageLinkAction,
} from "@/app/(client)/contacts/actions";

/**
 * The one row that makes a contact's read-only page. The copy button is the
 * same one the quote and invoice pages use, so the copied and failed lines are
 * the same words. Turning the link off asks once, then the old link stops.
 */
export function ContactClientLink({
  contactId,
  link,
}: {
  contactId: string;
  link: string | null;
}) {
  const [href, setHref] = useState<string | null>(link);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function make() {
    setError(null);
    setNote(null);
    startTransition(async () => {
      const result = await createClientPageLinkAction(contactId);
      if (result.error || !result.link) {
        setError(result.error ?? CLIENT_PAGE.linkFailed);
        return;
      }
      setHref(result.link);
    });
  }

  function turnOff() {
    setError(null);
    setNote(null);
    setConfirming(false);
    startTransition(async () => {
      const result = await turnOffClientPageLinkAction(contactId);
      if (result.error) {
        setError(result.error);
        return;
      }
      setHref(null);
      setNote(CLIENT_PAGE.offDone);
    });
  }

  return (
    <>
      <Card className="mb-3">
        <CardHeader title={CLIENT_PAGE.cardTitle} description={CLIENT_PAGE.cardBody} />
        <CardBody>
          {href ? (
            <div className="flex flex-wrap items-center gap-2">
              <CopyClientLinkButton value={href} />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-h-11"
                disabled={pending}
                onClick={() => setConfirming(true)}
              >
                {CLIENT_PAGE.off}
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="min-h-11"
              disabled={pending}
              onClick={() => void make()}
            >
              {CLIENT_PAGE.makeLink}
            </Button>
          )}
          {error ? (
            <p role="alert" className="mt-2 text-xs text-muted">
              {error}
            </p>
          ) : null}
          {note ? (
            <p role="status" className="mt-2 text-xs text-muted">
              {note}
            </p>
          ) : null}
        </CardBody>
      </Card>

      <ConfirmDialog
        open={confirming}
        title={CLIENT_PAGE.offTitle}
        description={CLIENT_PAGE.offBody}
        confirmLabel={CLIENT_PAGE.offConfirm}
        destructive
        onConfirm={turnOff}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
