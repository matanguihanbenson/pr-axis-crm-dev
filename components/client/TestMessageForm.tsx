"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { sendTestMessageAction } from "@/app/(client)/settings/test-message/actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

/** The one press on the test screen. It sends to the address typed here. */
export function TestMessageForm({ paused, canWrite }: { paused: boolean; canWrite: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [to, setTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (paused) {
    return (
      <p className="text-sm text-ink">
        Sending is paused for this business. Nothing will send until pr-axis turns it back on.
      </p>
    );
  }

  if (!canWrite) {
    return <p className="text-sm text-muted">Your role cannot send a test message.</p>;
  }

  async function send() {
    setError(null);
    setField(null);
    setPending(true);
    try {
      const result = await sendTestMessageAction({ to });
      if (!result.ok) {
        setError(result.error ?? "The test did not send. Try again in a minute.");
        if (result.field) setField(result.field);
        else toast.error("Test not sent", result.error ?? "The test did not send.");
        if (result.paused) router.refresh();
        return;
      }
      toast.success("Test message sent", `Sent to ${to.trim()}. Your messaging is working.`);
      setTo("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <Input
        label="Email address"
        type="email"
        value={to}
        error={field ?? undefined}
        maxLength={200}
        required
        onChange={(event) => {
          setTo(event.target.value);
          if (field) setField(null);
        }}
      />
      <p className="text-xs text-muted">
        A test can only go to a number or an address you type here, never to a list.
      </p>
      {error && !field ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
      <Button
        variant="primary"
        icon={<Send className="size-4" aria-hidden />}
        onClick={send}
        disabled={pending}
      >
        {pending ? "Sending" : "Send test message"}
      </Button>
    </div>
  );
}
