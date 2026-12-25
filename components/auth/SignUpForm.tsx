"use client";

import { useActionState } from "react";
import { Clock, Lock, Mail } from "lucide-react";
import { signUpAction } from "@/app/signup/actions";
import { AuthHeading } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput } from "@/components/ui/Input";
import { EMPTY_ACCOUNT_STATE } from "@/lib/forms/states";

export function SignUpForm() {
  const [state, formAction, pending] = useActionState(signUpAction, EMPTY_ACCOUNT_STATE);

  return (
    <form action={formAction} className="space-y-5">
      <AuthHeading title="Create your account">
        Start with your email and a password. Next we&apos;ll send a short code and ask five quick
        questions about your business.
      </AuthHeading>

      <p className="flex items-start gap-2 rounded-control border border-hairline bg-raised px-3 py-2.5 text-xs leading-relaxed text-muted">
        <Clock className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <span>About 3 minutes. You can leave any time and sign in again to pick up where you left off.</span>
      </p>

      <div className="space-y-4">
        <Input
          label="Email"
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@yourbusiness.com"
          startIcon={<Mail className="size-4" aria-hidden />}
          size="lg"
          required
          hasAutoFocus
          hint="We'll send your six-digit code here."
          error={state.fields.email}
        />
        <PasswordInput
          label="Password"
          id="password"
          name="password"
          autoComplete="new-password"
          startIcon={<Lock className="size-4" aria-hidden />}
          size="lg"
          required
          hint="At least 8 characters."
          error={state.fields.password}
        />
        <PasswordInput
          label="Confirm password"
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          startIcon={<Lock className="size-4" aria-hidden />}
          size="lg"
          required
          error={state.fields.confirmPassword}
        />
      </div>

      {state.error ? (
        <p
          role="alert"
          className="rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger"
        >
          {state.error}
        </p>
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="min-h-11 w-full" isLoading={pending}>
        Create account
      </Button>
    </form>
  );
}
