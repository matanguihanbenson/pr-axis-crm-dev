import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { NowBlock } from "@/lib/db/dashboard-now";

type Group = {
  key: string;
  title: string;
  count: string;
  empty: string;
  block: NowBlock;
};

/**
 * The top block: what needs the owner now, as real rows that open the record.
 * A block with nothing says so in one plain sentence and is never an empty card.
 */
export function NeedsNowCard({
  groups,
  nothing,
}: {
  groups: Group[];
  nothing: boolean;
}) {
  return (
    <Card>
      <CardHeader
        title="What needs you now"
        description="Today's work, in the order you would do it."
      />
      <CardBody className="border-t border-hairline">
        {nothing ? (
          <p className="py-2 text-sm text-muted">Nothing needs your attention right now.</p>
        ) : (
          <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
            {groups.map((group) => (
              <section key={group.key} aria-label={group.title} className="min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <h3 className="text-sm font-semibold text-ink">{group.title}</h3>
                  <p className="text-xs tabular-nums text-muted">{group.count}</p>
                </div>
                {group.block.items.length === 0 ? (
                  <p className="mt-1.5 text-sm text-muted">{group.empty}</p>
                ) : (
                  <ul className="mt-1 divide-y divide-hairline">
                    {group.block.items.map((item) => (
                      <li key={item.id}>
                        <Link
                          href={item.href}
                          className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-ink">{item.title}</span>
                            <span className="block truncate text-xs text-muted">{item.detail}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1 text-xs text-accent">
                            {item.action}
                            <ArrowRight aria-hidden className="size-3" />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export type { Group };
