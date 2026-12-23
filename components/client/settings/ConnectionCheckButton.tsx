"use client";

import { PlugZap } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { testConnectionAction } from "@/app/(client)/settings/integrations/actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { CONNECTION_CHECK_COPY, type ConnectionId } from "@/lib/integration-checks";

/** One read-only provider check, with the saved key left exactly as it was. */
export function ConnectionCheckButton({ connection }: { connection: ConnectionId }) {
  const toast = useToast();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function check() {
    if (pending) return;
    setPending(true);
    setError(null);
    const loadingId = toast.show({
      type: "loading",
      title: CONNECTION_CHECK_COPY.checking,
      icon: PlugZap,
      duration: null,
    });
    try {
      const result = await testConnectionAction(connection);
      if (loadingId) toast.dismiss(loadingId);
      if (!result.ok) {
        setError(result.error);
        toast.error(CONNECTION_CHECK_COPY.failed(CONNECTION_CHECK_COPY.failedGeneric), result.error);
        router.refresh();
        return;
      }
      setLine(result.line);
      toast.success(result.line);
      router.refresh();
    } catch {
      if (loadingId) toast.dismiss(loadingId);
      setError(CONNECTION_CHECK_COPY.failedGeneric);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-1 sm:items-end">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        icon={<PlugZap className="size-4" aria-hidden />}
        isLoading={pending}
        disabled={pending}
        onClick={check}
        className="touch-target min-h-11"
      >
        {CONNECTION_CHECK_COPY.action}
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
