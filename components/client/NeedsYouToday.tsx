import Link from "next/link";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  Inbox,
  ListChecks,
  ReceiptText,
  type LucideIcon,
} from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import type {
  OverdueBlock,
  TodayBlock,
  TodayItem,
  VisitsBlock,
} from "@/lib/db/dashboard-today";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { invoiceCountWords } from "@/lib/money-words";
import { cn } from "@/lib/utils/cn";

export type TodaySection =
  | {
      key: "invoices";
      title: string;
      href: string;
      block: OverdueBlock;
      empty: string;
    }
  | {
      key: "visits";
      title: string;
      href: string;
      block: VisitsBlock;
      emptyToday: string;
      emptyUpcoming: string;
    }
  | {
      key: "deals";
      title: string;
      href: string;
      block: TodayBlock;
      empty: string;
      rule: string;
    }
  | {
      key: "replies";
      title: string;
      href: string;
      block: TodayBlock;
      empty: string;
    };

const ICONS: Record<TodaySection["key"], LucideIcon> = {
  invoices: ReceiptText,
  visits: CalendarDays,
  deals: BriefcaseBusiness,
  replies: Inbox,
};

function ItemRows({ items }: { items: TodayItem[] }) {
  return (
    <ul className="divide-y divide-hairline">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={item.href}
            className="group flex min-h-11 items-center justify-between gap-2 py-2"
          >
            <span className="min-w-0">
              <span className="block font-medium text-sm text-ink wrap-anywhere group-hover:underline">
                {item.title}
              </span>
              <span className="block text-xs text-muted wrap-anywhere">{item.detail}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-xs text-accent">
              {item.action}
              <ArrowRight aria-hidden className="size-3" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EmptyLine({ text }: { text: string }) {
  return <p className="py-2 text-sm text-muted">{text}</p>;
}

function SectionHeader({
  section,
  count,
}: {
  section: Pick<TodaySection, "key" | "title" | "href">;
  count?: number;
}) {
  const Icon = ICONS[section.key];
  return (
    <h3>
      <Link
        href={section.href}
        className="touch-target flex items-center gap-2 py-1 text-xs font-semibold text-ink hover:underline"
      >
        <Icon aria-hidden className="size-4 shrink-0 text-muted" />
        {section.title}
        {count ? (
          <strong className="ml-auto shrink-0 tabular-nums">
            {count.toLocaleString("en-US")}
          </strong>
        ) : null}
      </Link>
    </h3>
  );
}

export function NeedsYouToday({
  sections,
  currency,
  stacked = false,
}: {
  sections: TodaySection[];
  currency: string | null;
  stacked?: boolean;
}) {
  if (!sections.length) return null;

  return (
    <Card>
      <CardHeader
        title="Needs you today"
        icon={<ListChecks className="size-4" aria-hidden />}
        description="The work that needs a decision first, from your business records."
      />
      <CardBody flush className="border-t border-hairline">
        <div
          className={cn(
            "grid grid-cols-1 gap-px bg-hairline",
            !stacked && sections.length > 1 && "md:grid-cols-2",
            !stacked && sections.length === 3 && "xl:grid-cols-3",
            !stacked && sections.length === 4 && "xl:grid-cols-4",
          )}
        >
          {sections.map((section) => (
            <section key={section.key} className="min-w-0 bg-surface px-4 py-2">
              {section.key === "invoices" ? (
                <>
                  <SectionHeader section={section} count={section.block.count || undefined} />
                  {section.block.count === 0 ? (
                    <EmptyLine text={section.empty} />
                  ) : (
                    <>
                      <p className="pb-1 text-sm font-medium tabular-nums text-ink">
                        {invoiceCountWords(section.block.count)} ·{" "}
                        {invoiceMoneyWords(section.block.totalCents, currency)} still owed
                      </p>
                      <ItemRows items={section.block.items} />
                    </>
                  )}
                </>
              ) : null}

              {section.key === "visits" ? (
                <>
                  <SectionHeader section={section} />
                  <div className="space-y-3">
                    <div>
                      <h4 className="pt-1 text-xs font-semibold text-muted">Today</h4>
                      {section.block.todayCount === 0 ? (
                        <EmptyLine text={section.emptyToday} />
                      ) : (
                        <ItemRows items={section.block.today} />
                      )}
                    </div>
                    <div className="border-t border-hairline pt-2">
                      <h4 className="pt-1 text-xs font-semibold text-muted">Next visits</h4>
                      {section.block.upcomingCount === 0 ? (
                        <EmptyLine text={section.emptyUpcoming} />
                      ) : (
                        <ItemRows items={section.block.upcoming} />
                      )}
                    </div>
                  </div>
                </>
              ) : null}

              {section.key === "deals" ? (
                <>
                  <SectionHeader section={section} count={section.block.count || undefined} />
                  <p className="pb-1 text-xs text-muted">{section.rule}</p>
                  {section.block.count === 0 ? (
                    <EmptyLine text={section.empty} />
                  ) : (
                    <ItemRows items={section.block.items} />
                  )}
                </>
              ) : null}

              {section.key === "replies" ? (
                <>
                  <SectionHeader section={section} count={section.block.count || undefined} />
                  {section.block.count === 0 ? (
                    <EmptyLine text={section.empty} />
                  ) : (
                    <ItemRows items={section.block.items} />
                  )}
                </>
              ) : null}
            </section>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}
