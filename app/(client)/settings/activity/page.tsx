import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { History } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { activitySentence } from "@/lib/activity";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { listActivityPage, type ActivityEntry } from "@/lib/db/activity";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Activity" };

const PAGE_SIZE = 50;

const INFO_BODY =
  "Activity shows who changed this business and when. It records contacts, companies, deals, quotes, invoices, payments, the team, and plan or module changes. Entries are kept for 180 days. A background job is shown as Automatic, and an action through a public link is shown as Client link. No card details, passwords, or full record contents are stored.";

function pageLimit(raw: string | string[] | undefined): number {
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isFinite(value) || value <= 0) return PAGE_SIZE;
  return Math.min(5000, Math.max(PAGE_SIZE, Math.floor(value / PAGE_SIZE) * PAGE_SIZE));
}

function timeLabel(value: string, timeZone: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

function groupByDay(rows: ActivityEntry[], timeZone: string) {
  const groups: Array<{ day: string; label: string; items: ActivityEntry[] }> = [];
  const byDay = new Map<string, { day: string; label: string; items: ActivityEntry[] }>();
  for (const row of rows) {
    const date = new Date(row.created_at);
    const day = Number.isNaN(date.getTime()) ? "unknown" : dateInZone(date, timeZone);
    let group = byDay.get(day);
    if (!group) {
      group = {
        day,
        label: day === "unknown" ? "Earlier" : formatDate(`${day}T12:00:00Z`, "UTC"),
        items: [],
      };
      byDay.set(day, group);
      groups.push(group);
    }
    group.items.push(row);
  }
  return groups;
}

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string | string[] }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "activity" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (role !== "client_admin") notFound();

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "activity",
        })}
      />
    );
  }

  const params = await searchParams;
  const limit = pageLimit(params.show);
  const activity = await listActivityPage(supabase, tenant.id, limit);
  if (!activity.ok) {
    return (
      <PanelError
        failure={await logPageFailure(activity.error, {
          tenantId: tenant.id,
          module: "activity",
        })}
      />
    );
  }

  const zone = tenant.timezone ?? "Asia/Manila";
  const groups = groupByDay(activity.data.rows, zone);

  return (
    <>
      <PageHeader
        title="Activity"
        description="See who changed the business and when."
        backHref="/settings"
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Activity" }]}
        info={<InfoPopover title="Activity" label="Activity" body={INFO_BODY} />}
      />

      <Card>
        <CardHeader
          title="Recent activity"
          description="Contacts, deals, quotes, invoices, payments, team, and plan changes, newest first. Kept for 180 days."
          icon={<History className="size-4" aria-hidden />}
        />
        <CardBody className="border-t border-hairline p-0">
          {activity.data.rows.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={History}
                title="No activity yet."
                headingLevel={2}
                description="Changes to contacts, deals, quotes, invoices, the team, and the plan will show here."
              />
            </div>
          ) : (
            <div className="divide-y divide-hairline">
              {groups.map((group) => (
                <section key={group.day} aria-label={group.label}>
                  <h2 className="bg-surface-subtle px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
                    {group.label}
                  </h2>
                  <ul className="divide-y divide-hairline">
                    {group.items.map((row) => (
                      <li
                        key={row.id}
                        className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-3"
                      >
                        <p className="min-w-0 flex-1 text-sm text-ink">
                          {activitySentence({
                            action: row.action,
                            actor: row.actor_name,
                            targetType: row.target_type,
                            targetLabel: row.target_label,
                          })}
                        </p>
                        <time
                          dateTime={row.created_at}
                          className="shrink-0 text-xs text-muted"
                        >
                          {timeLabel(row.created_at, zone)}
                        </time>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
          {activity.data.hasMore ? (
            <div className="border-t border-hairline p-4">
              <Button
                href={`/settings/activity?show=${limit + PAGE_SIZE}`}
                variant="secondary"
                className="touch-target min-h-11"
                icon={<History className="size-4" aria-hidden />}
              >
                Show more
              </Button>
            </div>
          ) : null}
        </CardBody>
      </Card>
    </>
  );
}
