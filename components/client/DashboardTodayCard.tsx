import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Inbox,
  ListChecks,
  ReceiptText,
  type LucideIcon,
} from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import {
  TODAY_CARD_COPY,
  type TodayCardData,
  type TodayCardGroupKey,
} from "@/lib/dashboard-today-card";
import { cn } from "@/lib/utils/cn";

const ICONS: Record<TodayCardGroupKey, LucideIcon> = {
  lateInvoices: ReceiptText,
  tasksDue: ListChecks,
  leadsToAnswer: Inbox,
  runningTimers: Clock,
};

function GroupRows({
  rows,
}: {
  rows: TodayCardData["groups"][number]["rows"];
}) {
  return (
    <ul className="divide-y divide-hairline">
      {rows.map((row) => (
        <li key={row.id}>
          <Link
            href={row.href}
            className="group flex min-h-11 items-center justify-between gap-2 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium wrap-anywhere text-ink group-hover:underline">
                {row.title}
              </span>
              <span className="block text-xs wrap-anywhere text-muted">{row.detail}</span>
            </span>
            <ArrowRight aria-hidden className="size-3 shrink-0 text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function DashboardTodayCard({
  data,
  stacked = false,
}: {
  data: TodayCardData;
  stacked?: boolean;
}) {
  return (
    <Card>
      <CardHeader
        title={TODAY_CARD_COPY.title}
        icon={<ListChecks className="size-4" aria-hidden />}
        description={data.groups.length > 0 ? TODAY_CARD_COPY.description : undefined}
        info={
          <InfoPopover
            title={TODAY_CARD_COPY.infoTitle}
            label={TODAY_CARD_COPY.title}
            body={TODAY_CARD_COPY.infoBody}
            align="end"
          />
        }
      />
      {data.groups.length === 0 ? (
        <CardBody flush className="border-t border-hairline px-4 py-3">
          <p className="text-sm text-muted">{TODAY_CARD_COPY.empty}</p>
        </CardBody>
      ) : (
        <CardBody flush className="border-t border-hairline">
          <div
            className={cn(
              "grid grid-cols-1 gap-px bg-hairline",
              !stacked && data.groups.length === 2 && "sm:grid-cols-2",
              !stacked && data.groups.length === 3 && "md:grid-cols-3",
              !stacked && data.groups.length >= 4 && "md:grid-cols-2 xl:grid-cols-4",
            )}
          >
            {data.groups.map((group) => {
              const Icon = ICONS[group.key];
              return (
                <section key={group.key} className="min-w-0 bg-surface px-4 py-3">
                  <h3 className="flex items-center justify-between gap-2">
                    <Link
                      href={group.href}
                      className="touch-target inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-ink hover:underline focus-visible:underline"
                    >
                      <Icon aria-hidden className="size-4 shrink-0 text-muted" />
                      {group.title}
                    </Link>
                    <strong className="shrink-0 text-xs tabular-nums text-muted">
                      {group.total.toLocaleString("en-US")}
                    </strong>
                  </h3>
                  <GroupRows rows={group.rows} />
                  {group.rest > 0 && group.restLabel ? (
                    <Link
                      href={group.href}
                      className="touch-target inline-flex min-h-11 items-center gap-1 text-xs font-medium text-accent hover:underline focus-visible:underline"
                    >
                      {group.restLabel}
                      <ArrowRight aria-hidden className="size-3 shrink-0" />
                    </Link>
                  ) : null}
                </section>
              );
            })}
          </div>
        </CardBody>
      )}
    </Card>
  );
}
