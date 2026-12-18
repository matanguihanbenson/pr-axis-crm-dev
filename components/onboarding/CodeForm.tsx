"use client";

import { useActionState } from "react";
import { verifyCodeAction, type CodeState } from "@/app/onboarding/actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

const INITIAL: CodeState = { error: null };

export function CodeForm({ slug }: { slug: string }) {
  const [state, formAction, pending] = useActionState(verifyCodeAction, INITIAL);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="slug" value={slug} />
      <Input
        label="6-digit code"
        id="code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        required
        size="lg"
        placeholder="123456"
        controlClassName="text-center text-lg tracking-[0.35em] tabular-nums"
        hasAutoFocus
      />
      {state.error ? (
        <p
          role="alert"
          className="rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger"
        >
          {state.error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={pending}>
        Continue
      </Button>
    </form>
  );
}
