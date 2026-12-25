import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { History } from "lucide-react";
import { z } from "zod";
import { ActivityFilters } from "@/components/client/activity/ActivityFilters";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { ListSummaryStrip, type ListSummaryTile } from "@/components/shared/ListSummaryStrip";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { activitySentence } from "@/lib/activity";
import {
  ACTIVITY_COPY,
  ACTIVITY_PAGE_SIZE,
  activityHref,
  activityListHref,
  activitySummaryLine,
  parseActivityPerson,
  parseActivityType,
} from "@/lib/activity-list";
import { getClientSession } from "@/lib/auth/session";
import { getActivityPage } from "@/lib/db/activity";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { listCountLine } from "@/lib/list-count";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Activity" };

const ROW_CLASS = "flex min-h-11 items-center gap-3 px-4 py-1.5";
const LINK_ROW_CLASS =
  "hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent";

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string | string[];
    person?: string | string[];
    page?: string | string[];
  }>;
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
  const type = parseActivityType(params.type);
  const person = parseActivityPerson(params.person);
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const activity = await getActivityPage(supabase, tenant.id, {
    type,
    person,
    page,
    timeZone,
  });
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

  const { rows, total, today, week, last, people } = activity.data;
  const pages = Math.ceil(total / ACTIVITY_PAGE_SIZE);
  const hrefFor = (nextPage: number) => activityListHref({ type, person, page: nextPage });
  if (page > 1 && page > pages) redirect(hrefFor(Math.max(1, pages)));

  const hasFilter = type !== "all" || Boolean(person);
  const countLine = listCountLine({
    shown: rows.length,
    total,
    one: ACTIVITY_COPY.countOne,
    many: ACTIVITY_COPY.countMany,
  });
  const personOptions = person && !people.includes(person) ? [person, ...people] : people;
  const latestValue = last
    ? activitySummaryLine(
        activitySentence({
          action: last.action,
          actor: last.actor_name,
          targetType: last.target_type,
          targetLabel: last.target_label,
          source: last.source,
        }),
      )
    : ACTIVITY_COPY.noActivity;
  const tiles: ListSummaryTile[] = [
    {
      key: "today",
      label: ACTIVITY_COPY.recordsToday,
      value: today.toLocaleString("en-US"),
    },
    {
      key: "week",
      label: ACTIVITY_COPY.recordsThisWeek,
      value: week.toLocaleString("en-US"),
    },
    {
      key: "latest",
      label: ACTIVITY_COPY.lastThing,
      value: latestValue,
      detail: last ? formatDateTime(last.created_at, timeZone) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title={ACTIVITY_COPY.title}
        description={ACTIVITY_COPY.description}
        info={<InfoPopover title={ACTIVITY_COPY.infoTitle} label="Activity" body={ACTIVITY_COPY.infoBody} />}
      />
      <div className="space-y-4">
        <ListSummaryStrip tiles={tiles} />
        <Card>
          <header className="space-y-3 px-4 py-3">
            <ActivityFilters type={type} person={person} people={personOptions} hasFilter={hasFilter} />
            <p role="status" aria-live="polite" className="text-sm font-medium tabular-nums text-ink">
              {countLine}
              <span className="font-normal text-muted"> · Newest first</span>
            </p>
          </header>
          <CardBody flush className="border-t border-hairline">
            {rows.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={History}
                  title={ACTIVITY_COPY.emptyTitle}
                  description={ACTIVITY_COPY.emptyDescription}
                  headingLevel={2}
                  action={
                    hasFilter ? (
                      <Button href="/activity" variant="secondary" size="sm">
                        {ACTIVITY_COPY.clearFilters}
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <ul aria-label="Activity records">
                {rows.map((row) => {
                  const sentence = activitySentence({
                    action: row.action,
                    actor: row.actor_name,
                    targetType: row.target_type,
                    targetLabel: row.target_label,
                    source: row.source,
                  });
                  const href = activityHref(row);
                  const body = (
                    <>
                      <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-4 text-ink wrap-anywhere">
                        {sentence}
                      </span>
                      <span className="flex max-w-32 shrink-0 flex-col items-end text-right text-xs leading-4 text-muted sm:max-w-44">
                        <span className="max-w-full truncate font-medium text-ink">
                          {row.actor_name || "Someone"}
                        </span>
                        <time dateTime={row.created_at} className="tabular-nums">
                          {formatDateTime(row.created_at, timeZone)}
                        </time>
                      </span>
                    </>
                  );
                  return (
                    <li
                      key={row.id}
                      data-activity-id={row.id}
                      className="relative after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-hairline last:after:hidden"
                    >
                      {href ? (
                        <Link href={href} className={`${ROW_CLASS} ${LINK_ROW_CLASS}`}>
                          {body}
                        </Link>
                      ) : (
                        <div className={ROW_CLASS}>{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
          {pages > 1 ? (
            <footer className="flex justify-center border-t border-hairline py-3 text-xs">
              <Pagination page={page} pages={pages} href={hrefFor} label="Activity pages" />
            </footer>
          ) : null}
        </Card>
      </div>
    </>
  );
}
