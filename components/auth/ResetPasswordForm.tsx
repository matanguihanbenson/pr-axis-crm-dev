"use client";

import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/shared/useToast";
import { resetPasswordAction } from "@/lib/auth/actions";
import { EMPTY_ACCOUNT_STATE } from "@/lib/forms/states";
import { toastFailed } from "@/lib/toast";

export function ResetPasswordForm({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState(
    resetPasswordAction,
    EMPTY_ACCOUNT_STATE,
  );
  const toast = useToast();

  useEffect(() => {
    if (state.error) toast.show(toastFailed("change your password", state.error));
  }, [state, toast]);

  return (
    <form action={formAction} className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-xl font-semibold tracking-tight text-ink">
          Choose a new password
        </h1>
        <p className="text-sm text-muted">Set a new password for {email}.</p>
      </div>

      <div className="space-y-4">
        <Input
          label="New password"
          id="newPassword"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          error={state.fields.newPassword}
          maxLength={72}
          required
          hasAutoFocus
        />
        <Input
          label="Confirm new password"
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          error={state.fields.confirmPassword}
          maxLength={72}
          required
        />
      </div>

      {state.error ? (
        <p
          role="alert"
          className="rounded-control border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          {state.error}
        </p>
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
        {pending ? "Saving..." : "Save new password"}
      </Button>

      <Button href="/login" variant="ghost" size="sm" className="w-full">
        Back to sign in
      </Button>
    </form>
  );
}
