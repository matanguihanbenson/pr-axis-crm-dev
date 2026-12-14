"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/shared/useToast";
import { markLeadContactedAction } from "@/app/(client)/leads/actions";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

/** The row records the first reply through the contact writer the app has. */
export function MarkContactedButton({ leadId, name }: { leadId: string; name: string }) {
  const [pending, setPending] = useState(false);
  const toast = useToast();
  const router = useRouter();

  async function mark() {
    setPending(true);
    try {
      const result = await markLeadContactedAction(leadId);
      if (result.error) throw new Error(result.error);
      toast.show(TOAST_COPY.contactUpdated(name));
      router.refresh();
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "Nothing changed.";
      toast.show(toastFailed("mark the lead as contacted", detail));
    } finally {
      setPending(false);
    }
  }

  return (
    <Button size="sm" variant="secondary" onClick={mark} disabled={pending}>
      {pending ? "Saving…" : "Mark contacted"}
    </Button>
  );
}
