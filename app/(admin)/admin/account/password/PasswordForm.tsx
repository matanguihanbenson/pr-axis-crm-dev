"use client";

import { useActionState, useEffect } from "react";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { EMPTY_ACCOUNT_STATE } from "@/lib/forms/states";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { changePasswordAction } from "../actions";

export function PasswordForm() {
  const [state, formAction, pending] = useActionState(changePasswordAction, EMPTY_ACCOUNT_STATE);
  const toast = useToast();

  useEffect(() => {
    if (state.notice) toast.show(TOAST_COPY.passwordChanged());
    if (state.error) toast.show(toastFailed("change your password", state.error));
  }, [state, toast]);

  return (
    <form action={formAction} className="space-y-4">
      <Input
        label="Current password"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        error={state.fields.currentPassword}
        required
      />
      <Input
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters."
        error={state.fields.newPassword}
        maxLength={72}
        required
      />
      <Input
        label="Confirm new password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        error={state.fields.confirmPassword}
        maxLength={72}
        required
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving..." : "Change password"}
        </Button>
        {state.error ? (
          <p role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        ) : null}
        {state.notice ? <p className="text-sm text-muted">{state.notice}</p> : null}
      </div>
    </form>
  );
}
