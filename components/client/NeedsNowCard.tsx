import Link from "next/link";
import { ArrowRight, CalendarDays, CheckCircle2, Clock3, Inbox, ListChecks, UsersRound } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { NowBlock } from "@/lib/db/dashboard-now";
import { cn } from "@/lib/utils/cn";

const GROUPS = {
  bookings: { icon: CalendarDays, href: "/calendar" },
  waiting: { icon: Inbox, href: "/messages" },
  leads: { icon: UsersRound, href: "/leads" },
  quiet: { icon: Clock3, href: "/pipeline" },
};

export type Group = {
  key: keyof typeof GROUPS;
  title: string;
  empty: string;
  block: NowBlock;
};

export function NeedsNowCard({ groups }: { groups: Group[] }) {
  if (!groups.length) return null;
  const hasItems = groups.some((group) => group.block.items.length > 0);

  return (
    <Card>
      <CardHeader
        title="What needs you now"
        icon={<ListChecks className="size-4" />}
        description={hasItems ? "Today's work, in the order you would do it." : undefined}
      />
      <CardBody flush className="border-t border-hairline">
        {!hasItems ? (
          <p className="flex items-center gap-2 px-4 py-3 text-sm text-muted">
            <CheckCircle2 className="size-4 shrink-0 text-ok" aria-hidden />
            Nothing needs your attention right now.
          </p>
        ) : (
          <section
            aria-label="Today's work"
            className={cn(
              "grid grid-cols-1 gap-px bg-hairline",
              groups.length > 1 && "md:grid-cols-2",
              groups.length === 3 && "xl:grid-cols-3",
              groups.length === 4 && "xl:grid-cols-4",
            )}
          >
            {groups.map(({ key, title, block, empty }) => {
              const { icon: Icon, href } = GROUPS[key];
              return (
                <section key={key} className="min-w-0 bg-surface px-4 py-2">
                  <h3>
                    <Link href={href} className="touch-target flex items-center gap-2 py-1 text-xs font-semibold text-ink hover:underline">
                      <Icon aria-hidden className="size-4 shrink-0 text-muted" />
                      {title}
                      <strong className="ml-auto shrink-0 tabular-nums">{block.count.toLocaleString("en-US")}</strong>
                    </Link>
                  </h3>
                  {!block.items.length ? (
                    <p className="py-2 text-xs text-muted">{empty}</p>
                  ) : (
                    <ul className="divide-y divide-hairline">
                      {block.items.map((item) => (
                        <li key={item.id}>
                          <Link
                            href={item.href}
                            className="group flex min-h-11 items-center justify-between gap-2 py-2"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium text-ink group-hover:underline">{item.title}</span>
                              <span className="block text-xs wrap-anywhere text-muted">{item.detail}</span>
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
              );
            })}
          </section>
        )}
      </CardBody>
    </Card>
  );
}
