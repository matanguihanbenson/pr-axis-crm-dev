"use client";

import { useActionState, useState } from "react";
import { Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  requestPasswordResetAction,
  signInAction,
  type LoginState,
} from "@/lib/auth/actions";

const INITIAL: LoginState = { error: null, notice: null };

export function LoginForm() {
  const [mode, setMode] = useState<"signin" | "reset">("signin");
  const [signInState, signIn] = useActionState(signInAction, INITIAL);
  const [resetState, reset] = useActionState(requestPasswordResetAction, INITIAL);
  const state = mode === "signin" ? signInState : resetState;

  return (
    <form action={mode === "signin" ? signIn : reset} className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-xl font-semibold tracking-tight text-ink">
          {mode === "signin" ? "Sign in" : "Reset your password"}
        </h1>
        <p className="text-sm text-muted">
          {mode === "signin"
            ? "Use the email and password pr-axis set up for you."
            : "Enter your email and we will send you a reset link."}
        </p>
      </div>

      <div className="space-y-4">
        <Input
          label="Email"
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@yourbusiness.com"
          startIcon={<Mail className="size-4" />}
          size="lg"
          required
          hasAutoFocus
        />

        {mode === "signin" ? (
          <Input
            label="Password"
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            startIcon={<Lock className="size-4" />}
            size="lg"
            required
          />
        ) : null}

        <div className="flex justify-end">
          <button
            type="button"
            className="text-xs text-muted underline-offset-2 hover:text-ink hover:underline"
            onClick={() => setMode(mode === "signin" ? "reset" : "signin")}
          >
            {mode === "signin" ? "Forgot password?" : "Back to sign in"}
          </button>
        </div>
      </div>

      {state.error ? (
        <p
          role="alert"
          className="rounded-control border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          {state.error}
        </p>
      ) : null}
      {state.notice ? (
        <p
          role="status"
          className="rounded-control border border-ok/30 bg-ok/10 px-3 py-2 text-xs text-ok"
        >
          {state.notice}
        </p>
      ) : null}

      <Button type="submit" variant="primary" size="lg" className="w-full">
        {mode === "signin" ? "Sign in" : "Send reset link"}
      </Button>
    </form>
  );
}
