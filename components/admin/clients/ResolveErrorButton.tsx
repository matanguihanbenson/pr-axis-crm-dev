"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { resolveTenantError } from "@/app/(admin)/admin/clients/actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function ResolveErrorButton({ eventId }: { eventId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const toast = useToast();

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant="secondary"
        disabled={busy}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await resolveTenantError(eventId);
            if (result.error) {
              setError(result.error);
              toast.show(toastFailed("resolve the error", result.error));
              return;
            }
            toast.show(TOAST_COPY.errorResolved());
            router.refresh();
          });
        }}
      >
        Mark resolved
      </Button>
      {error ? (
        <p role="alert" className="max-w-56 text-right text-[0.6875rem] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
