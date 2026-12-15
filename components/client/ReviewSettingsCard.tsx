"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useSettingsDirty } from "@/components/client/SettingsTabs";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { saveReviewSettingsAction } from "@/app/(client)/settings/review-actions";
import { REVIEW_SETTINGS, type ReviewMode } from "@/lib/review-words";

const MODE_OPTIONS = [
  { value: "ours", label: "Our review page" },
  { value: "google", label: "Your Google review page" },
];

/**
 * One plain choice and, when Google is chosen, the link to paste. The app never
 * reads a Google review, so the card says that in one line and promises nothing.
 */
export function ReviewSettingsCard({
  mode,
  link,
  canWrite,
}: {
  mode: ReviewMode;
  link: string | null;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [choice, setChoice] = useState<ReviewMode>(mode);
  const [googleLink, setGoogleLink] = useState(link ?? "");
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  useSettingsDirty("email", dirty);
  const { isPending: pending, mutate } = useOptimisticSave<{ mode: ReviewMode; link: string }>({
    value: { mode, link: link ?? "" },
    loading: "Saving the review settings…",
    action: async (next) => {
      const result = await saveReviewSettingsAction({
        mode: next.mode,
        link: next.mode === "google" ? next.link : null,
      });
      return { error: result.error, value: next };
    },
    onSuccess: () => {
      setDirty(false);
      toast.success("Review settings saved");
      router.refresh();
    },
    onError: (detail) => {
      setChoice(mode);
      setGoogleLink(link ?? "");
      setDirty(false);
      setError(detail);
      toast.error("Not saved", detail);
    },
  });

  function save() {
    setError(null);
    mutate({ mode: choice, link: googleLink });
  }

  return (
    <Card>
      <CardHeader
        title="Where people leave a review"
        description="After a finished job, the request takes your customer to one of these two places."
      />
      <CardBody className="space-y-4 border-t border-hairline">
        <Select
          label="Where should people go?"
          options={MODE_OPTIONS}
          value={choice}
          onChange={(value) => {
            setChoice(value === "google" ? "google" : "ours");
            setDirty(true);
          }}
          disabled={!canWrite}
        />

        {choice === "google" ? (
          <Input
            label="Your Google review link"
            value={googleLink}
            onChange={(event) => {
              setGoogleLink(event.target.value);
              setDirty(true);
            }}
            placeholder="https://g.page/r/your-business/review"
            inputMode="url"
            maxLength={500}
            hint="Paste the whole link. It must start with https:// and a real domain."
            error={choice === "google" ? (error ?? undefined) : undefined}
            isDisabled={!canWrite}
          />
        ) : (
          <p className="text-sm text-muted">
            Our page asks for a star rating, the name to show and a few words. One link works once.
          </p>
        )}

        <p className="text-xs text-muted">{REVIEW_SETTINGS.googleLine}</p>

        {choice === "google" && error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        {canWrite ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={save} disabled={pending}>
              {pending ? "Saving" : "Save"}
            </Button>
          </div>
        ) : (
          <p className="text-xs text-muted">Ask the business owner to change this setting.</p>
        )}
      </CardBody>
    </Card>
  );
}
