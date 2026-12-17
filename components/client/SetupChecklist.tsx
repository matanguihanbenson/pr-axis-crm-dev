"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Check, ListChecks, Lock } from "lucide-react";
import { dismissWorkspaceSetupAction } from "@/app/(client)/dashboard/actions";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { WorkspaceSetupChecklist } from "@/lib/db/workspace-setup";

export function SetupChecklist({ checklist }: { checklist: WorkspaceSetupChecklist }) {
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (checklist.dismissed || checklist.allDone || checklist.steps.length === 0 || hidden) {
    return null;
  }

  function dismiss() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await dismissWorkspaceSetupAction();
      if (result.ok) {
        setHidden(true);
        router.refresh();
        return;
      }
      setError(result.error);
    });
  }

  return (
    <Card>
      <CardHeader
        title="Set up your workspace"
        icon={<ListChecks className="size-4" aria-hidden />}
        description="Finish these steps to get the most from PR-AXIS."
      />
      <CardBody flush className="border-t border-hairline">
        <div className="flex flex-wrap items-center justify-between gap-x-3 px-4 py-1">
          <p className="text-xs font-medium tabular-nums text-muted">
            {checklist.done} of {checklist.total} done
          </p>
          <button
            type="button"
            onClick={dismiss}
            disabled={pending}
            className="touch-target inline-flex min-h-11 items-center rounded-control px-2 text-xs font-medium text-accent hover:underline focus-visible:underline disabled:opacity-60"
          >
            Dismiss
          </button>
        </div>
        {error ? (
          <p role="alert" className="px-4 pb-2 text-xs text-danger">
            {error}
          </p>
        ) : null}
        <ol className="divide-y divide-hairline border-t border-hairline">
          {checklist.steps.map((step) => (
            <li key={step.key}>
              {step.locked ? (
                <div className="flex min-h-11 items-start gap-3 px-4 py-2.5">
                  <Lock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-sm font-medium wrap-anywhere text-muted">{step.title}</p>
                    <p className="mt-0.5 text-xs wrap-anywhere text-muted">{step.lockLine}</p>
                  </div>
                </div>
              ) : (
                <Link
                  href={step.href}
                  className="group flex min-h-11 items-center gap-3 px-4 py-2.5 hover:bg-raised/50"
                >
                  {step.done ? (
                    <Check className="size-4 shrink-0 text-ok" aria-hidden />
                  ) : (
                    <span
                      aria-hidden
                      className="size-4 shrink-0 rounded-full border border-current text-muted"
                    />
                  )}
                  <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere text-ink group-hover:underline">
                    {step.done ? <span className="sr-only">Done: </span> : null}
                    {step.title}
                  </span>
                  <ArrowRight className="size-3.5 shrink-0 text-muted" aria-hidden />
                </Link>
              )}
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
}
