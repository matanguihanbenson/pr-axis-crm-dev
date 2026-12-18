"use client";

import Link from "next/link";
import { ChevronLeft, X } from "lucide-react";
import { useTransition } from "react";
import { leaveOnboardingAction } from "@/app/onboarding/actions";
import { Button } from "@/components/ui/Button";
import { ONBOARDING_EXIT } from "@/lib/onboarding-flow";

const LINK_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-control px-2.5 text-sm font-medium text-ink underline underline-offset-2 hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const BACK_CLASS =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-0.5 rounded-control px-1.5 text-sm font-medium text-muted hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const ICON_CLASS =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * The clear way out on every signup and onboarding screen. Before an account
 * exists it links to sign in; once signed in, it leaves through the server so
 * an unverified signup is cleaned up and a saved draft is kept.
 */
export function OnboardingExit({ mode = "session" }: { mode?: "session" | "link" }) {
  const [pending, startTransition] = useTransition();

  if (mode === "link") {
    return (
      <div className="flex flex-wrap items-center justify-end gap-0.5">
        <Link href="/login" className={BACK_CLASS}>
          <ChevronLeft className="size-4" aria-hidden />
          Back
        </Link>
        <Link href="/login" className={LINK_CLASS}>
          {ONBOARDING_EXIT.signInInstead}
        </Link>
      </div>
    );
  }

  const leave = () =>
    startTransition(() => {
      void leaveOnboardingAction();
    });

  return (
    <div className="flex flex-wrap items-center justify-end gap-0.5">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11 px-2"
        isLoading={pending}
        disabled={pending}
        onClick={leave}
      >
        {ONBOARDING_EXIT.signInInstead}
      </Button>
      <button
        type="button"
        onClick={leave}
        disabled={pending}
        aria-label={ONBOARDING_EXIT.closeLabel}
        title={ONBOARDING_EXIT.closeLabel}
        className={ICON_CLASS}
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
