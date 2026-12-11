import { CheckCircle2 } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { SetupChecklist as Checklist } from "@/lib/db/setup";
import { cn } from "@/lib/utils/cn";

/**
 * The four step setup card. A step is done from its saved effect, never from a
 * form that was opened, and it hides when all four are done.
 */
export function SetupChecklist({ checklist }: { checklist: Checklist }) {
  if (checklist.allDone) return null;
  const next = checklist.steps.find((step) => !step.done);

  return (
    <Card className="mb-6">
      <CardHeader title="Setup" description={checklist.sentence} />
      <CardBody className="grid gap-3 border-t border-hairline pt-4 md:grid-cols-2 xl:grid-cols-4">
        {checklist.steps.map((step) => {
          const isNext = step.key === next?.key;
          return (
            <section
              key={step.key}
              aria-current={isNext ? "step" : undefined}
              className={cn(
                "flex min-h-11 flex-col gap-1 rounded-control border p-3",
                isNext ? "border-accent bg-raised" : "border-hairline",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">{step.title}</h3>
                {step.done ? (
                  <span className="flex items-center gap-1 text-xs text-ok">
                    <CheckCircle2 className="size-3.5" aria-hidden />
                    Done
                  </span>
                ) : (
                  <span className={isNext ? "text-xs text-accent" : "text-xs text-muted"}>
                    {isNext ? "Next" : "Not yet"}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink">{step.line}</p>
              <p className="text-xs text-muted">{step.help}</p>
              {step.done ? null : (
                <>
                  {step.ask ? <p className="text-xs text-muted">{step.ask}</p> : null}
                  <a
                    href={step.href}
                    className="mt-1 inline-flex min-h-11 items-center text-xs text-accent hover:underline"
                  >
                    {step.press}
                  </a>
                </>
              )}
            </section>
          );
        })}
      </CardBody>
    </Card>
  );
}
