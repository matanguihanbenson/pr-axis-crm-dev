"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clearLoginLockout } from "@/app/(admin)/admin/health-actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { toastFailed } from "@/lib/toast";

export function ClearLockoutButton({
  email,
  eventId,
}: {
  email: string;
  eventId: string;
}) {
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
            const result = await clearLoginLockout(email, eventId);
            if (result.error) {
              setError(result.error);
              toast.show(toastFailed("clear the lockout", result.error));
              return;
            }
            if (result.cleared) {
              toast.success(result.notice ?? `Lockout cleared for ${email}.`);
            } else {
              toast.info(result.notice ?? "No lockout found for that email.");
            }
            router.refresh();
          });
        }}
      >
        {busy ? "Clearing..." : "Clear lockout"}
      </Button>
      {error ? (
        <p role="alert" className="max-w-56 text-right text-[0.6875rem] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
