import Link from "next/link";
import { CalendarDays, ListChecks, ReceiptText, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/utils/cn";

export const DASHBOARD_TODAY_COPY = {
  tasks: {
    one: "task due today",
    many: "tasks due today",
    meaning: "Open tasks due today assigned to you.",
    empty: "No tasks due today.",
  },
  visits: {
    one: "visit today",
    many: "visits today",
    meaning: "Visits booked for today.",
    empty: "No visits booked for today.",
  },
  invoices: {
    one: "invoice past due",
    many: "invoices past due",
    meaning: "Sent invoices past the due date with money still owed.",
    empty: "No invoice is overdue.",
  },
} as const;

export type DashboardTodayRowKey = keyof typeof DASHBOARD_TODAY_COPY;

export type DashboardTodayRowItem = {
  key: DashboardTodayRowKey;
  href: string;
  count: number;
};

const ICONS: Record<DashboardTodayRowKey, LucideIcon> = {
  tasks: ListChecks,
  visits: CalendarDays,
  invoices: ReceiptText,
};

export function dashboardTodayRowLabel(key: DashboardTodayRowKey, count: number): string {
  const copy = DASHBOARD_TODAY_COPY[key];
  return `${count.toLocaleString("en-US")} ${count === 1 ? copy.one : copy.many}`;
}

export function DashboardTodayRow({ items }: { items: DashboardTodayRowItem[] }) {
  if (items.length === 0) return null;

  return (
    <Card>
      <ul
        className={cn(
          "grid grid-cols-1 gap-px bg-hairline",
          items.length === 2 && "sm:grid-cols-2",
          items.length === 3 && "sm:grid-cols-3",
        )}
      >
        {items.map((item) => {
          const copy = DASHBOARD_TODAY_COPY[item.key];
          const Icon = ICONS[item.key];
          return (
            <li key={item.key} className="min-w-0 bg-surface">
              {item.count > 0 ? (
                <Link
                  href={item.href}
                  aria-label={dashboardTodayRowLabel(item.key, item.count)}
                  className="group flex min-h-11 items-center gap-2 px-4 py-3 hover:bg-raised/50 focus-visible:bg-raised/50"
                >
                  <Icon aria-hidden className="size-4 shrink-0 text-muted" />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-baseline gap-x-1.5">
                      <span className="text-2xl leading-none font-semibold tabular-nums text-ink">
                        {item.count.toLocaleString("en-US")}
                      </span>{" "}
                      <span className="text-sm font-medium text-ink group-hover:underline">
                        {item.count === 1 ? copy.one : copy.many}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs wrap-anywhere text-muted">
                      {copy.meaning}
                    </span>
                  </span>
                </Link>
              ) : (
                <p className="px-4 py-2 text-sm text-muted">{copy.empty}</p>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
