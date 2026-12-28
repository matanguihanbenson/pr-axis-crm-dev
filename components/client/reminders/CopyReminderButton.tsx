"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/shared/useToast";
import { copyText } from "@/lib/clipboard";
import { REMINDER_MESSAGE } from "@/lib/reminder-message";

/**
 * One press copies the reminder words. Nothing is sent and nothing is recorded;
 * a refused clipboard reads as a plain line under the button.
 */
export function CopyReminderButton({ message }: { message: string }) {
  const toast = useToast();
  const [failed, setFailed] = useState(false);

  async function copy() {
    setFailed(false);
    const copied = await copyText(message);
    if (!copied) {
      setFailed(true);
      return;
    }
    toast.success(REMINDER_MESSAGE.copied, REMINDER_MESSAGE.copiedDetail);
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="min-h-11"
        icon={<Copy className="size-4" aria-hidden />}
        onClick={() => void copy()}
      >
        {REMINDER_MESSAGE.press}
      </Button>
      {failed ? (
        <p role="alert" className="text-xs text-muted wrap-anywhere">
          {REMINDER_MESSAGE.failed}
        </p>
      ) : null}
    </div>
  );
}
