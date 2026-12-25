"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Check, ListChecks } from "lucide-react";
import { hideFirstRunChecklistAction } from "@/app/(client)/dashboard/actions";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  FIRST_RUN_CHECKLIST_COPY,
  type FirstRunChecklist as FirstRunChecklistData,
} from "@/lib/first-run-checklist";

export function FirstRunChecklist({ checklist }: { checklist: FirstRunChecklistData }) {
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!checklist.visible || hidden) {
    return null;
  }

  function hide() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await hideFirstRunChecklistAction();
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
        title={FIRST_RUN_CHECKLIST_COPY.title}
        icon={<ListChecks className="size-4" aria-hidden />}
        description={FIRST_RUN_CHECKLIST_COPY.description}
        action={
          <button
            type="button"
            onClick={hide}
            disabled={pending}
            className="touch-target inline-flex min-h-11 items-center rounded-control px-2 text-xs font-medium text-accent hover:underline focus-visible:underline disabled:opacity-60"
          >
            {FIRST_RUN_CHECKLIST_COPY.hide}
          </button>
        }
      />
      <CardBody flush className="border-t border-hairline">
        {error ? (
          <p role="alert" className="px-4 pt-2 text-xs text-danger">
            {error}
          </p>
        ) : null}
        <ol className="divide-y divide-hairline">
          {checklist.steps.map((step) => (
            <li key={step.key}>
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
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium wrap-anywhere text-ink group-hover:underline">
                    {step.title}
                  </span>
                  <span className="block text-xs wrap-anywhere text-muted">{step.purpose}</span>
                </span>
                {step.done ? (
                  <span className="shrink-0 text-xs font-medium text-ok">
                    {FIRST_RUN_CHECKLIST_COPY.done}
                  </span>
                ) : (
                  <ArrowRight className="size-3.5 shrink-0 text-muted" aria-hidden />
                )}
              </Link>
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
}
