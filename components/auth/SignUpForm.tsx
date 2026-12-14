"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Lock, Mail } from "lucide-react";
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
        Start with your email and a password.
      </AuthHeading>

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

      <div className="space-y-4">
        <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={pending}>
          Create account
        </Button>
        <p className="border-t border-hairline pt-4 text-center text-sm text-muted">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-ink underline underline-offset-2"
          >
            Sign in
          </Link>
          .
        </p>
      </div>
    </form>
  );
}
