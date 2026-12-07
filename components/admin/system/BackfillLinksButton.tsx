"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { backfillBookingLinksAction } from "@/app/(admin)/admin/system/actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { toastFailed } from "@/lib/toast";

export function BackfillLinksButton() {
  const router = useRouter();
  const toast = useToast();
  const [busy, startTransition] = useTransition();

  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={busy}
      onClick={() => {
        startTransition(async () => {
          const result = await backfillBookingLinksAction();
          if (result.error) {
            toast.show(toastFailed("fill the booking links", result.error));
            return;
          }
          if (result.notice) toast.success(result.notice);
          router.refresh();
        });
      }}
    >
      {busy ? "Filling..." : "Fill missing booking links"}
    </Button>
  );
}
