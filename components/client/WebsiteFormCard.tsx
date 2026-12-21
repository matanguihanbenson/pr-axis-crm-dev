"use client";

import { useState, useTransition } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { CopyClientLinkButton } from "@/components/client/quotes/CopyClientLinkButton";
import {
  createWebsiteFormLinkAction,
  turnOffWebsiteFormAction,
} from "@/app/(client)/settings/actions";
import { WEBSITE_FORM } from "@/lib/website-form";

/**
 * The one card that makes a business's website form link. The copy button is
 * the shared one, so the copied and failed lines are the same words on every
 * link card.
 */
export function WebsiteFormCard({ link }: { link: string | null }) {
  const [href, setHref] = useState<string | null>(link);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function make() {
    setError(null);
    setNote(null);
    startTransition(async () => {
      const result = await createWebsiteFormLinkAction();
      if (result.error || !result.link) {
        setError(result.error ?? WEBSITE_FORM.linkFailed);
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
      const result = await turnOffWebsiteFormAction();
      if (result.error) {
        setError(result.error);
        return;
      }
      setHref(null);
      setNote(WEBSITE_FORM.offDone);
    });
  }

  return (
    <>
      <Card>
        <CardHeader title={WEBSITE_FORM.cardTitle} description={WEBSITE_FORM.cardBody} />
        <CardBody className="space-y-3 border-t border-hairline pt-4">
          {href ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                readOnly
                aria-label="Website form link"
                value={href}
                className="min-h-11 min-w-0 flex-1 rounded-control border border-hairline bg-raised px-3 text-sm text-ink outline-none focus-visible:border-accent"
              />
              <CopyClientLinkButton value={href} />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-h-11"
                disabled={pending}
                onClick={() => setConfirming(true)}
              >
                {WEBSITE_FORM.off}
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
              {WEBSITE_FORM.makeLink}
            </Button>
          )}
          {error ? (
            <p role="alert" className="text-xs text-muted">
              {error}
            </p>
          ) : null}
          {note ? (
            <p role="status" className="text-xs text-muted">
              {note}
            </p>
          ) : null}
        </CardBody>
      </Card>

      <ConfirmDialog
        open={confirming}
        title={WEBSITE_FORM.offTitle}
        description={WEBSITE_FORM.offBody}
        confirmLabel={WEBSITE_FORM.offConfirm}
        destructive
        onConfirm={turnOff}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
