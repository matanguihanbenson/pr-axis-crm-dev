"use client";

import { useActionState, useEffect } from "react";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { EMPTY_ACCOUNT_STATE } from "@/lib/forms/states";
import { toastFailed } from "@/lib/toast";
import { saveProfileAction } from "./actions";

export function ProfileForm({ fullName }: { fullName: string }) {
  const [state, formAction, pending] = useActionState(saveProfileAction, EMPTY_ACCOUNT_STATE);
  const toast = useToast();

  useEffect(() => {
    if (state.notice) toast.success("Name saved", "Your name was updated.");
    if (state.error) toast.show(toastFailed("save your name", state.error));
  }, [state, toast]);

  return (
    <form action={formAction} className="space-y-4">
      <Input
        label="Name"
        name="fullName"
        defaultValue={fullName}
        error={state.fields.fullName}
        maxLength={80}
        required
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving..." : "Save name"}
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
