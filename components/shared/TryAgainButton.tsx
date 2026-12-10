"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

/**
 * Re-runs the server render that failed. A route boundary passes its own reset;
 * a panel or a layout asks the router to refresh instead.
 */
export function TryAgainButton({
  onReset,
  label = "Try again",
}: {
  onReset?: () => void;
  label?: string;
}) {
  const router = useRouter();
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={() => {
        if (onReset) onReset();
        else router.refresh();
      }}
    >
      {label}
    </Button>
  );
}
