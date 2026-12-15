import { Avatar } from "@astryxdesign/core/Avatar";
import { CalendarClock } from "lucide-react";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import { MarkContactedButton } from "./MarkContactedButton";
import {
  LEAD_TABS,
  LEADS_EMPTY,
  type LeadGroup,
  type LeadTabKey,
} from "@/lib/db/leads-content";

const TAB_LABELS: Record<LeadTabKey, string> = {
  all: "All",
  waiting: "Waiting for a first reply",
  revisit: "Revisit set",
  not_contacted: "Not contacted",
  found: "Find clients",
};

const GROUP_EMPTY: Record<string, string> = {
  booking: "No lead came from the booking page.",
  message: "No lead came from a message.",
  form: "No lead came from a form.",
  phone: "No lead came from a call.",
  import: "No lead came in from an import.",
  found: "No lead was found on the map yet.",
  hand: "No lead was added by hand.",
};

export function LeadsList({
  groups,
  tabs,
  tab,
}: {
  groups: LeadGroup[];
  tabs: Record<LeadTabKey, number>;
  tab: LeadTabKey;
}) {
  const empty =
    tab === "waiting"
      ? LEADS_EMPTY.waiting
      : tab === "revisit"
        ? LEADS_EMPTY.revisit
        : tab === "not_contacted"
          ? LEADS_EMPTY.notContacted
          : LEADS_EMPTY.page;

  return (
    <Card className="@container">
      <h2 className="sr-only">Leads</h2>
      <CardBody flush>
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline p-3">
          <ViewSwitcher label="Lead views" items={LEAD_TABS.map((value) => ({
            value,
            href: value === "all" ? "/leads" : `/leads?tab=${value}`,
            label: `${TAB_LABELS[value]} (${tabs[value]})`,
            isActive: tab === value,
          }))} />
          <p className="text-xs text-muted">Grouped by source</p>
        </header>

        {groups.length === 0 ? (
          <p className="p-4 text-sm text-muted">{empty}</p>
        ) : (
          <>
            {groups.map((group) => (
              <section key={group.key} aria-label={group.label}>
                <header className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-hairline bg-raised px-4 py-2">
                  <h3 className="text-sm font-semibold text-ink">{group.label}</h3>
                  <p className="text-xs tabular-nums text-muted">
                    {group.count} {group.count === 1 ? "lead" : "leads"}
                  </p>
                </header>
                {group.rows.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-muted">
                    {GROUP_EMPTY[group.key] ?? LEADS_EMPTY.all}
                  </p>
                ) : (
                  <ul className="divide-y divide-hairline">
                    {group.rows.map((row) => (
                      <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-raised">
                        <Avatar name={row.name} alt="" size="sm" tooltip={false} />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <Link
                              href={row.href}
                              className="inline-flex min-h-11 items-center wrap-anywhere @sm:min-h-7 text-sm font-semibold text-ink underline-offset-2 hover:underline"
                            >
                              {row.name}
                            </Link>
                            {row.company ? (
                              <span className="wrap-anywhere text-xs text-muted">{row.company}</span>
                            ) : null}
                            {row.waiting ? <Badge tone="warn">Waiting for a reply</Badge> : null}
                          </div>
                          <p className="text-xs text-muted">{row.cameWords}</p>
                          {row.note ? <p className="line-clamp-2 text-xs wrap-anywhere text-muted">{row.note}</p> : null}
                          {row.revisitWords ? (
                            <p className="flex items-center gap-1.5 text-xs font-medium text-ink"><CalendarClock className="size-3.5" aria-hidden />{row.revisitWords}</p>
                          ) : null}
                        </div>
                        {row.waiting ? (
                          <MarkContactedButton leadId={row.id} name={row.name} />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </>
        )}
      </CardBody>
    </Card>
  );
}
