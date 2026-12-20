"use client";

import { Mail } from "lucide-react";
import { useState } from "react";
import { sendTestEmailAction } from "@/app/(client)/settings/integrations/actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { TEST_EMAIL_COPY } from "@/lib/mail/test-email";

/** Sends one test to the signed-in owner, then shows what the provider said. */
export function SendTestEmailButton() {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (pending) return;
    setPending(true);
    setError(null);
    const loadingId = toast.show({
      type: "loading",
      title: TEST_EMAIL_COPY.sending,
      icon: Mail,
      duration: null,
    });
    try {
      const result = await sendTestEmailAction();
      if (loadingId) toast.dismiss(loadingId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setLine(result.line);
    } catch {
      if (loadingId) toast.dismiss(loadingId);
      setError(TEST_EMAIL_COPY.refused);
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
        icon={<Mail className="size-4" aria-hidden />}
        isLoading={pending}
        onClick={send}
        className="touch-target min-h-11"
      >
        Send a test email
      </Button>
      {line ? (
        <p role="status" aria-live="polite" className="text-xs wrap-anywhere text-muted">
          {line}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs wrap-anywhere text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
