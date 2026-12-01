"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Switch } from "@astryxdesign/core/Switch";
import {
  regenerateClientPreviewToken,
  setClientPreviewEnabled,
} from "@/app/(admin)/admin/clients/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { CopyButton } from "@/components/shared/CopyButton";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { formatDate } from "@/lib/utils/format";

export function PreviewCard({
  tenantId,
  enabled,
  link,
  expiresAt,
}: {
  tenantId: string;
  enabled: boolean;
  link: string;
  expiresAt: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function changeEnabled(next: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await setClientPreviewEnabled(tenantId, next);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("update the client preview", result.error));
        return;
      }
      toast.show(next ? TOAST_COPY.clientPreviewOn() : TOAST_COPY.clientPreviewOff());
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader
        title="Client preview"
        description="Share the client app with sample data, without sharing a login or real customer data."
        info={
          <InfoPopover
            title="Client preview"
            label="client preview"
            body="A link your client can open without signing in. It shows their branding, modules, stages and business hours, with sample data everywhere else. Turn it off or regenerate it at any time."
          />
        }
      />
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-ink">Preview link</p>
            <p className="mt-0.5 text-xs text-muted">
              {enabled ? "The link is active." : "The link is off until you turn it on."}
            </p>
          </div>
          <Switch
            label="Client preview link"
            value={enabled}
            onChange={(next) => changeEnabled(next)}
            isLoading={pending}
            size="sm"
          />
        </div>

        {enabled ? (
          <div className="rounded-control border border-hairline bg-raised p-3">
            <p className="break-all text-sm text-ink">{link}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <CopyButton value={link} />
              <Button
                size="sm"
                variant="secondary"
                href={link}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted">
              {expiresAt ? `Expires ${formatDate(expiresAt)}.` : "No expiry set."}
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => {
              setError(null);
              setRegenerateOpen(true);
            }}
          >
            Regenerate link
          </Button>
        </div>

        <p className="text-xs text-muted">
          The client preview shows sample data, never real customer data.
        </p>

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </CardBody>

      <ConfirmDialog
        open={regenerateOpen}
        title="Regenerate the client preview link?"
        description="The current link stops working immediately. The preview stays on with a new link."
        confirmLabel="Regenerate link"
        destructive
        onClose={() => setRegenerateOpen(false)}
        onConfirm={async () => {
          setError(null);
          const result = await regenerateClientPreviewToken(tenantId);
          if (result.error) {
            setError(result.error);
            toast.show(toastFailed("regenerate the client preview link", result.error));
            return;
          }
          toast.show(TOAST_COPY.clientPreviewRegenerated());
          router.refresh();
        }}
      />
    </Card>
  );
}
