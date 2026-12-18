"use client";

import { useActionState, useTransition, useState } from "react";
import { resendSignupCodeAction, verifySignupCodeAction, type VerifyState } from "@/app/onboarding/verify/actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

const EMPTY: VerifyState = { error: null, notice: null };

export function SignupVerifyForm({ email, sendFailed }: { email: string; sendFailed: boolean }) {
  const [state, formAction, pending] = useActionState(verifySignupCodeAction, EMPTY);
  const [resending, startResend] = useTransition();
  const [resendState, setResendState] = useState<VerifyState>(
    sendFailed
      ? { error: "The code could not be sent. Check the platform email settings, then use Send a new code.", notice: null }
      : EMPTY,
  );

  return (
    <div className="space-y-4">
      {resendState.error ? (
        <p role="alert" className="rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
          {resendState.error}
        </p>
      ) : resendState.notice ? (
        <p role="status" className="text-sm text-ok">{resendState.notice}</p>
      ) : email ? (
        <p className="text-sm text-muted">
          We sent a six-digit code to <strong className="font-medium text-ink">{email}</strong>. Enter it to continue.
        </p>
      ) : null}

      <form action={formAction} className="space-y-5">
        <Input
          label="Code"
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="123456"
          size="lg"
          controlClassName="text-center text-lg tracking-[0.35em] tabular-nums"
          required
          hasAutoFocus
          error={state.error ?? undefined}
        />
        <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={pending}>
          Verify email
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
        <p className="text-sm text-muted">Did not get it?</p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          isLoading={resending}
          onClick={() =>
            startResend(async () => {
              setResendState(await resendSignupCodeAction());
            })
          }
        >
          Send a new code
        </Button>
      </div>
      <p className="border-t border-hairline pt-4 text-xs leading-relaxed text-muted">
        Need another account? Choose <strong className="font-medium text-ink">Sign in instead</strong>{" "}
        at the top. Leaving now removes this unfinished signup.
      </p>
    </div>
  );
}
