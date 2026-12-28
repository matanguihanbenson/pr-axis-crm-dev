import { CalendarClock } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  COMING_UP,
  comingUpAmounts,
  type ComingUpFacts,
} from "@/lib/reports-coming-up";

export function ComingUpCard({
  facts,
  sentence,
  lines,
  currency,
}: {
  facts: ComingUpFacts;
  sentence: string;
  lines: readonly string[];
  currency: string | null;
}) {
  const amounts = comingUpAmounts(facts, currency);
  return (
    <Card>
      <CardHeader
        title={COMING_UP.title}
        icon={<CalendarClock className="size-4" aria-hidden />}
        description={COMING_UP.description}
      />
      <CardBody className="border-t border-hairline">
        {facts.empty ? (
          <EmptyState compact icon={CalendarClock} title={COMING_UP.empty} />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="text-lg font-semibold tabular-nums text-ink">{amounts.in}</p>
                {facts.in.cents > 0 ? (
                  <p className="text-xs text-muted">{COMING_UP.expectedIn}</p>
                ) : null}
              </div>
              <div>
                <p className="text-lg font-semibold tabular-nums text-ink">{amounts.out}</p>
                {facts.out.cents > 0 ? (
                  <p className="text-xs text-muted">{COMING_UP.goingOut}</p>
                ) : null}
              </div>
            </div>
            <p className="mt-3 text-sm text-ink">{sentence}</p>
            {lines.length > 0 ? (
              <ul className="mt-3 divide-y divide-hairline border-t border-hairline">
                {lines.map((line) => (
                  <li
                    key={line}
                    className="flex min-h-11 items-center py-2 text-sm tabular-nums text-ink wrap-anywhere"
                  >
                    {line}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
