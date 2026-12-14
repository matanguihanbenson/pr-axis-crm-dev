"use client";

import { Send } from "lucide-react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/shared/useToast";
import { updateInbox } from "@/app/(client)/messages/actions";

/** Team messages keep their send box, through the action that already sends. */
export function TeamCompose() {
  const [draft, setDraft] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();

  function send() {
    if (!draft.trim()) return;
    start(async () => {
      const error = await updateInbox({ action: "send", body: draft });
      if (error) {
        toast.error("Not saved", error);
        return;
      }
      setDraft("");
      toast.success("Message sent");
      router.refresh();
    });
  }

  return (
    <div className="mt-4 space-y-2 border-t border-hairline pt-4">
      <Textarea
        label="Team message"
        isDisabled={pending}
        rows={2}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={4000}
      />
      <Button size="sm" variant="primary" icon={<Send aria-hidden />} onClick={send} disabled={pending || !draft.trim()}>
        {pending ? "Sending…" : "Send"}
      </Button>
    </div>
  );
}
