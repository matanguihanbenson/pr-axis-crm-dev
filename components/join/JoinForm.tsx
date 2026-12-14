"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput } from "@/components/ui/Input";
import { checkCodeAction, completeJoinAction } from "@/app/join/[inviteId]/actions";

/**
 * Two steps, as the mail reads: the code from the email, then the name and the
 * password. The code is checked by the server before the password fields show,
 * so a wrong code never reaches an account.
 */
export function JoinForm({
  inviteId,
  email,
  businessName,
  inviterName,
}: {
  inviteId: string;
  email: string;
  businessName: string;
  inviterName: string;
}) {
  const [step, setStep] = useState<"code" | "details">("code");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submitCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    start(async () => {
      const result = await checkCodeAction({ inviteId, code });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setStep("details");
    });
  }

  function submitDetails(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    start(async () => {
      const result = await completeJoinAction({ inviteId, code, name, password });
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        {inviterName} invited <span className="text-ink">{email}</span> to {businessName}.
      </p>

      {step === "code" ? (
        <form onSubmit={submitCode} className="space-y-3">
          <Input
            label="Six-digit code"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            hint="The code is in the email from pr-axis."
            placeholder="000000"
            maxLength={6}
            required
            error={error ?? undefined}
          />
          <Button type="submit" variant="primary" disabled={pending || code.length !== 6}>
            {pending ? "Checking" : "Continue"}
          </Button>
        </form>
      ) : (
        <form onSubmit={submitDetails} className="space-y-3">
          <Input
            label="Your name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Andrea Cruz"
            maxLength={120}
            required
          />
          <PasswordInput
            label="Password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            hint="At least 8 characters."
            maxLength={72}
            required
            error={error ?? undefined}
          />
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Joining" : `Join ${businessName}`}
          </Button>
        </form>
      )}

      <p className="text-xs text-muted">
        Already have a sign-in? <Link href="/login">Sign in</Link>.
      </p>
    </div>
  );
}
