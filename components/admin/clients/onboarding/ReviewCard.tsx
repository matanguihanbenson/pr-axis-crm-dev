"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markClientReviewed, requestClientChanges } from "@/app/(admin)/admin/clients/actions";
import { ApproveTenantButton } from "@/components/admin/clients/onboarding/ApproveTenantButton";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { CopyButton } from "@/components/shared/CopyButton";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Input";
import type { TenantStatus } from "@/lib/db/types";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function ReviewCard({
  tenantId,
  tenantName,
  status,
  reviewLink,
  autoActivated,
  reviewed,
}: {
  tenantId: string;
  tenantName: string;
  status: TenantStatus;
  reviewLink: string;
  autoActivated: boolean;
  reviewed: boolean;
}) {
  const router = useRouter();
  const [changesOpen, setChangesOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [reviewPending, startReview] = useTransition();
  const toast = useToast();

  const ready = status === "ready_for_review";

  return (
    <Card>
      <CardHeader
        title="Review"
        description="Check the tenant, then approve it or send it back."
        info={
          <InfoPopover
            title="Review"
            label="review"
            body="For you only. The client does not see this link. Open it to preview the tenant exactly as it will look live."
          />
        }
      />
      <CardBody className="space-y-4">
        <div className="rounded-control border border-hairline bg-raised p-3">
          <p className="text-xs text-muted">Review link</p>
          <p className="mt-1 break-all text-sm text-ink">{reviewLink}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <CopyButton value={reviewLink} />
            <Button
              size="sm"
              variant="secondary"
              href={reviewLink}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted">
            For you only. The client does not see this link. Open it to preview the tenant exactly
            as it will look live.
          </p>
        </div>

        <div className="space-y-2 border-t border-hairline pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {status === "active" && autoActivated && !reviewed ? (
              <Button
                disabled={reviewPending}
                onClick={() => {
                  setError(null);
                  startReview(async () => {
                    const result = await markClientReviewed(tenantId);
                    if (result.error) {
                      setError(result.error);
                      toast.show(toastFailed("mark the client reviewed", result.error));
                      return;
                    }
                    toast.show(TOAST_COPY.clientReviewed(tenantName));
                    router.refresh();
                  });
                }}
              >
                Mark reviewed
              </Button>
            ) : null}
            <ApproveTenantButton tenantId={tenantId} tenantName={tenantName} disabled={!ready} />
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => {
                setError(null);
                setChangesOpen(true);
              }}
            >
              Request changes
            </Button>
          </div>
          {ready || autoActivated ? null : (
            <p className="text-xs text-muted">The client has not submitted onboarding yet.</p>
          )}
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </CardBody>

      <ConfirmDialog
        open={changesOpen}
        title="Request changes?"
        description="This sends your note to the client and reopens onboarding with a new code."
        confirmLabel="Request changes"
        destructive={false}
        onClose={() => setChangesOpen(false)}
        onConfirm={async () => {
          setError(null);
          startTransition(async () => {
            const result = await requestClientChanges(tenantId, note);
            if (result.error) {
              setError(result.error);
              toast.show(toastFailed("request changes", result.error));
              return;
            }
            setNote("");
            toast.show(TOAST_COPY.changesRequested(tenantName));
            router.refresh();
          });
        }}
      >
        <Textarea
          label="What needs to change?"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={2000}
        />
      </ConfirmDialog>
    </Card>
  );
}
