import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  COMING_UP,
  COMING_UP_PAGE_HREF,
  comingUpAmounts,
  type ComingUpFacts,
  type ComingUpRow,
} from "@/lib/reports-coming-up";

function SideLink({
  href,
  amount,
  label,
  isWords,
}: {
  href: string;
  amount: string;
  label: string;
  isWords: boolean;
}) {
  return (
    <Link
      href={href}
      className="touch-target inline-flex min-h-11 max-w-full flex-wrap items-baseline gap-x-1 rounded-control text-ink underline-offset-2 hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span className="text-lg font-semibold tabular-nums">{amount}</span>
      {isWords ? null : <span className="text-xs text-muted">{label}</span>}
    </Link>
  );
}

export function ComingUpCard({
  facts,
  sentence,
  rows,
  currency,
}: {
  facts: ComingUpFacts;
  sentence: string;
  rows: readonly ComingUpRow[];
  currency: string | null;
}) {
  const amounts = comingUpAmounts(facts, currency);
  const inHref = `${COMING_UP_PAGE_HREF}#in`;
  const outHref = `${COMING_UP_PAGE_HREF}#out`;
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
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-4">
              <SideLink
                href={inHref}
                amount={amounts.in}
                label={COMING_UP.expectedIn}
                isWords={facts.in.cents === 0}
              />
              <SideLink
                href={outHref}
                amount={amounts.out}
                label={COMING_UP.goingOut}
                isWords={facts.out.cents === 0}
              />
            </div>
            <p className="mt-3 text-sm text-ink">{sentence}</p>
            {rows.length > 0 ? (
              <ul className="mt-3 divide-y divide-hairline border-t border-hairline">
                {rows.map((line) => (
                  <li
                    key={`${line.name}-${line.day}-${line.amount}`}
                    className="flex min-h-11 min-w-0 items-center gap-2 py-2 text-sm"
                  >
                    <span className="min-w-0 truncate text-ink">{line.name}</span>
                    <span className="ml-auto shrink-0 tabular-nums text-muted">
                      {line.amount} · {line.day}
                      {line.late ? ` · ${line.late}` : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {facts.leftOut ? (
              <p className="mt-3 text-xs text-muted">{facts.leftOut}</p>
            ) : null}
          </>
        )}
        <div className="mt-3 border-t border-hairline pt-1">
          <Link
            href={COMING_UP_PAGE_HREF}
            className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:underline"
          >
            {COMING_UP.seeAll}
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}
