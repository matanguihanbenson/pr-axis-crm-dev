import Link from "next/link";
import { Card, CardBody } from "@/components/ui/Card";
import { NEEDS_TODAY_COPY, type NeedsTodayData } from "@/lib/dashboard-needs-today";
import { cn } from "@/lib/utils/cn";

/**
 * The Dashboard "What needs you today" strip. Each card is one count and one
 * plain line that opens the filtered list for that count. A zero card is a calm
 * line, not a zero; when every card is zero the strip becomes one line.
 */
export function DashboardNeedsToday({ data }: { data: NeedsTodayData }) {
  if (data.items.length === 0) return null;

  if (data.allClear) {
    return (
      <section aria-label={NEEDS_TODAY_COPY.title}>
        <Card>
          <CardBody>
            <p className="text-sm wrap-anywhere text-muted">{NEEDS_TODAY_COPY.allClear}</p>
          </CardBody>
        </Card>
      </section>
    );
  }

  const tile =
    "flex min-h-11 min-w-0 flex-col justify-center gap-1 rounded-control border border-hairline px-3 py-2 text-left";

  return (
    <section aria-label={NEEDS_TODAY_COPY.title}>
      <Card>
        <CardBody>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {data.items.map((item) => (
              <li key={item.key} className="min-w-0">
                {item.count > 0 ? (
                  <Link
                    href={item.href}
                    aria-label={item.detail ? `${item.line}. ${item.detail}` : item.line}
                    className={cn(
                      tile,
                      "bg-raised text-ink no-underline transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                    )}
                  >
                    <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm leading-5">
                      <span className="text-2xl leading-none font-semibold tabular-nums text-ink">
                        {item.count.toLocaleString("en-US")}
                      </span>
                      <span className="font-medium wrap-anywhere text-ink">{item.phrase}</span>
                    </span>
                    {item.detail ? (
                      <span className="text-xs leading-4 wrap-anywhere text-muted">{item.detail}</span>
                    ) : null}
                  </Link>
                ) : (
                  <p
                    className={cn(
                      tile,
                      "flex-row items-center border-transparent bg-surface text-sm leading-5 wrap-anywhere text-muted",
                    )}
                  >
                    {item.empty}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>
    </section>
  );
}
