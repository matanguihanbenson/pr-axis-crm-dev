"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { startProjectFromQuoteAction } from "@/app/(client)/projects/actions";
import { PROJECT_FROM_QUOTE } from "@/lib/projects";

/**
 * Starts one project from an accepted quote. The confirm asks only for the
 * project name, filled from the quote title; the person and the value come from
 * the quote itself, and the new project opens only after the server agrees.
 */
export function StartProjectButton({
  quoteId,
  quoteNumber,
  defaultName,
  pressLabel = PROJECT_FROM_QUOTE.press,
}: {
  quoteId: string;
  quoteNumber: string;
  defaultName: string;
  /** The lead's quote card names the source, since the lead page is not a quote. */
  pressLabel?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);

  function openDialog() {
    setError(null);
    setName(defaultName);
    setOpen(true);
  }

  async function start() {
    const projectName = name.trim();
    if (!projectName) {
      setError(PROJECT_FROM_QUOTE.noName);
      return;
    }
    setError(null);
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: PROJECT_FROM_QUOTE.starting,
      duration: null,
    });
    try {
      const result = await startProjectFromQuoteAction(quoteId, projectName);
      if (result.error || !result.id) {
        const message = result.error ?? PROJECT_FROM_QUOTE.failed;
        setError(message);
        toast.error(PROJECT_FROM_QUOTE.failedTitle, message);
        return;
      }
      setOpen(false);
      toast.success(PROJECT_FROM_QUOTE.toast, PROJECT_FROM_QUOTE.done(projectName));
      router.push(`/projects/${result.id}`);
    } catch {
      setError(PROJECT_FROM_QUOTE.failed);
      toast.error(PROJECT_FROM_QUOTE.failedTitle, PROJECT_FROM_QUOTE.failed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="primary"
        className="min-h-11"
        disabled={pending}
        isLoading={pending}
        onClick={openDialog}
      >
        {pressLabel}
      </Button>

      <ConfirmDialog
        open={open}
        title={PROJECT_FROM_QUOTE.confirmTitle}
        description={PROJECT_FROM_QUOTE.confirm(quoteNumber)}
        confirmLabel={PROJECT_FROM_QUOTE.confirmPress}
        destructive={false}
        confirmDisabled={pending || !name.trim()}
        onConfirm={start}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
      >
        <div className="space-y-2">
          <Input
            label={PROJECT_FROM_QUOTE.nameLabel}
            hint={PROJECT_FROM_QUOTE.nameHint}
            value={name}
            maxLength={200}
            onChange={(event) => setName(event.target.value)}
          />
          {error ? (
            <p role="alert" className="text-xs text-danger wrap-anywhere">
              {error}
            </p>
          ) : null}
        </div>
      </ConfirmDialog>
    </>
  );
}
