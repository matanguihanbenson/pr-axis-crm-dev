import { ArrowRight, CheckCircle2, ListChecks } from "lucide-react";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { SetupChecklist as Checklist } from "@/lib/db/setup";
import { cn } from "@/lib/utils/cn";

export function SetupChecklist({ checklist }: { checklist: Checklist }) {
  if (checklist.allDone) return null;
  const next = checklist.steps.find((step) => !step.done);

  return (
    <Card>
      <CardHeader
        title="Setup"
        icon={<ListChecks className="size-4" />}
        description={checklist.sentence}
        action={
          <progress
            aria-label="Setup"
            value={checklist.done}
            max={checklist.steps.length}
            className="block h-1.5 w-28 max-w-full overflow-hidden rounded-full accent-accent"
          />
        }
      />
      <CardBody flush className="border-t border-hairline">
        <ol className="grid gap-px bg-hairline sm:grid-cols-2 xl:grid-cols-4">
          {checklist.steps.map((step, index) => {
            const current = step.key === next?.key;
            return (
              <li
                key={step.key}
                aria-current={current ? "step" : undefined}
                className={cn("flex min-w-0 flex-col px-4 py-3", current ? "bg-raised" : "bg-surface")}
              >
                <p className={cn("mb-1 flex items-center gap-1.5 text-xs font-medium", step.done ? "text-ok" : "text-muted")}>
                  {step.done ? <CheckCircle2 className="size-4" aria-hidden /> : (
                    <span aria-hidden className="grid size-4 place-items-center rounded-full border border-current">{index + 1}</span>
                  )}
                  {step.done ? "Done" : current ? "Next" : "Not yet"}
                </p>
                <h3 className="text-sm font-semibold text-ink">{step.title}</h3>
                {!step.done && (
                  <>
                    <details className="my-1 text-xs leading-5 text-muted" open={current}>
                      <summary className="touch-target cursor-pointer hover:text-ink">{step.line}</summary>
                      <p>{step.help}</p>
                    </details>
                    <Link
                      href={step.ask || step.key === "country" ? "/support/new" : step.href}
                      className="touch-target mt-auto inline-flex items-center gap-1 pt-1 text-xs font-medium text-accent hover:underline"
                    >
                      {step.ask ?? (step.key === "country" ? "New ticket" : step.press)}
                      <ArrowRight className="size-3.5 shrink-0" aria-hidden />
                    </Link>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      </CardBody>
    </Card>
  );
}
