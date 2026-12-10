"use client";

import { useActionState, useTransition, useState } from "react";
import { resendSignupCodeAction, verifySignupCodeAction, type VerifyState } from "@/app/onboarding/verify/actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

const EMPTY: VerifyState = { error: null, notice: null };

export function SignupVerifyForm({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState(verifySignupCodeAction, EMPTY);
  const [resending, startResend] = useTransition();
  const [resendState, setResendState] = useState<VerifyState>(EMPTY);

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        We sent a six-digit code to <span className="text-ink">{email}</span>. Enter it to continue.
      </p>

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
          required
          hasAutoFocus
          error={state.error ?? undefined}
        />
        <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={pending}>
          Verify email
        </Button>
      </form>

      {resendState.error ? (
        <p role="alert" className="rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
          {resendState.error}
        </p>
      ) : null}
      {resendState.notice ? (
        <p role="status" className="rounded-control border border-ok/30 bg-ok/10 px-3 py-2.5 text-sm text-ok">
          {resendState.notice}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-hairline pt-5">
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
    </div>
  );
}
