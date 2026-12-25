"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { useToast } from "@/components/shared/useToast";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { saveRecapEnabledAction } from "@/app/(client)/settings/emails/recap-actions";
import { RECAP_COPY } from "@/lib/weekly-recap";

/**
 * The Monday recap switch. The switch moves at once, the toast says the save is
 * in flight, and a failure puts the switch back and says it did not save.
 */
export function WeeklyRecapCard({
  enabled,
  isOwner,
}: {
  enabled: boolean;
  isOwner: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [on, setOn] = useState(enabled);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    if (!isOwner || pending) return;
    const next = !on;
    setOn(next);
    setError(null);
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: RECAP_COPY.saving,
      duration: null,
    });
    try {
      const result = await saveRecapEnabledAction({ enabled: next });
      if (result.error) {
        setOn(!next);
        setError(result.error);
        toast.error(RECAP_COPY.notSaved, result.error);
        return;
      }
      toast.success(RECAP_COPY.saved);
      router.refresh();
    } finally {
      setPending(false);
      if (loadingId) toast.dismiss(loadingId);
    }
  }

  return (
    <Card>
      <CardHeader
        title={RECAP_COPY.settingTitle}
        icon={<Mail className="size-4" aria-hidden />}
        description={RECAP_COPY.settingLine}
      />
      <CardBody className="flex items-center justify-between gap-3 border-t border-hairline">
        <span className="min-w-0 text-sm text-ink">
          {on ? "Recap emails are on." : "Recap emails are off."}
          {!isOwner ? (
            <span className="mt-1 block text-xs text-muted">
              Ask the business owner to change this setting.
            </span>
          ) : null}
          {error ? (
            <span role="alert" className="mt-1 block text-xs text-danger">
              {error}
            </span>
          ) : null}
          <a
            href={RECAP_COPY.helpHref}
            className="mt-1 inline-block text-xs underline underline-offset-2 text-muted hover:text-ink"
          >
            {RECAP_COPY.helpLink}
          </a>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={RECAP_COPY.settingTitle}
          aria-disabled={!isOwner || pending}
          disabled={!isOwner || pending}
          onClick={toggle}
          className={`touch-target inline-flex h-6 w-11 shrink-0 items-center rounded-[4px] border border-hairline p-0.5 transition-colors disabled:opacity-60 ${
            on ? "bg-accent" : "bg-surface"
          }`}
        >
          <span
            className={`block size-5 rounded-[2px] bg-elevated transition-transform ${
              on ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </CardBody>
    </Card>
  );
}
