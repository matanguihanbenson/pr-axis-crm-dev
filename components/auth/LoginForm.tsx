"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput } from "@/components/ui/Input";
import {
  requestPasswordResetAction,
  signInAction,
  type LoginState,
} from "@/lib/auth/actions";

const INITIAL: LoginState = { error: null, notice: null, captchaRequired: false };
const TURNSTILE_SCRIPT_ID = "cf-turnstile-script";
const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
      theme: "auto";
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export function LoginForm({
  turnstileSiteKey,
  startInReset = false,
}: {
  turnstileSiteKey: string | null;
  startInReset?: boolean;
}) {
  const [mode, setMode] = useState<"signin" | "reset">(
    startInReset ? "reset" : "signin",
  );
  const [signInState, signIn, signInPending] = useActionState(signInAction, INITIAL);
  const [resetState, reset, resetPending] = useActionState(
    requestPasswordResetAction,
    INITIAL,
  );
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReady, setTurnstileReady] = useState(false);
  const turnstileContainer = useRef<HTMLDivElement>(null);
  const turnstileWidget = useRef<string | null>(null);
  const state = mode === "signin" ? signInState : resetState;
  const pending = mode === "signin" ? signInPending : resetPending;
  const showCaptcha =
    mode === "signin" && signInState.captchaRequired && Boolean(turnstileSiteKey);

  useEffect(() => {
    if (!showCaptcha || !turnstileSiteKey) return;
    if (window.turnstile) {
      setTurnstileReady(true);
      return;
    }

    let script = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = TURNSTILE_SCRIPT_ID;
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const loaded = () => setTurnstileReady(true);
    script.addEventListener("load", loaded);
    return () => script.removeEventListener("load", loaded);
  }, [showCaptcha, turnstileSiteKey]);

  useEffect(() => {
    if (!showCaptcha || !turnstileSiteKey || !turnstileReady) return;
    const container = turnstileContainer.current;
    if (!container || !window.turnstile) return;

    const widget = window.turnstile.render(container, {
      sitekey: turnstileSiteKey,
      callback: setTurnstileToken,
      "expired-callback": () => setTurnstileToken(""),
      "error-callback": () => setTurnstileToken(""),
      theme: "auto",
    });
    turnstileWidget.current = widget;

    return () => {
      window.turnstile?.remove(widget);
      turnstileWidget.current = null;
    };
  }, [showCaptcha, turnstileSiteKey, turnstileReady]);

  // A token is single-use, so each returned state starts a fresh challenge.
  useEffect(() => {
    setTurnstileToken("");
    if (turnstileWidget.current && window.turnstile) {
      window.turnstile.reset(turnstileWidget.current);
    }
  }, [signInState]);

  return (
    <form action={mode === "signin" ? signIn : reset} className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-ink">
          {mode === "signin" ? "Sign in" : "Reset your password"}
        </h1>
        <p className="text-sm text-muted">
          {mode === "signin"
            ? "Use the email and password pr-axis set up for you."
            : "Enter your email and we will send you a reset link."}
        </p>
      </div>

      <div className="space-y-5">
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
          <PasswordInput
            label="Password"
            id="password"
            name="password"
            autoComplete="current-password"
            startIcon={<Lock className="size-4" />}
            size="lg"
            required
          />
        ) : null}

        {showCaptcha ? (
          <div className="space-y-2">
            <p className="text-xs text-muted">
              Complete the verification to continue.
            </p>
            <div ref={turnstileContainer} />
            <input type="hidden" name="cf-turnstile-response" value={turnstileToken} />
          </div>
        ) : null}

        <div className="flex justify-end">
          <button
            type="button"
            className="text-sm text-muted underline-offset-2 hover:text-ink hover:underline"
            onClick={() => setMode(mode === "signin" ? "reset" : "signin")}
          >
            {mode === "signin" ? "Forgot password?" : "Back to sign in"}
          </button>
        </div>
      </div>

      {state.error ? (
        <p
          role="alert"
          className="rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger"
        >
          {state.error}
        </p>
      ) : null}
      {state.notice ? (
        <p
          role="status"
          className="rounded-control border border-ok/30 bg-ok/10 px-3 py-2.5 text-sm text-ok"
        >
          {state.notice}
        </p>
      ) : null}

      <Button
        type="submit"
        variant="primary"
        size="lg"
        className="w-full"
        isLoading={pending}
      >
        {mode === "signin" ? "Sign in" : "Send reset link"}
      </Button>
    </form>
  );
}
