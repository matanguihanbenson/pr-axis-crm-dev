import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { FollowUpsList } from "@/components/client/follow-ups/FollowUpsList";
import { FollowUpSearch } from "@/components/client/follow-ups/FollowUpSearch";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { PanelSkeleton } from "@/components/shared/PanelSkeleton";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Card } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { listFollowUps } from "@/lib/db/follow-ups";
import { followUpAssignees } from "@/lib/db/follow-up";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { FOLLOW_UP_SUMMARY, followUpHref } from "@/lib/follow-ups";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Follow-ups" };

async function FollowUps({
  tenantId,
  userId,
  today,
  search,
  owner,
  due,
  canWrite,
}: {
  tenantId: string;
  userId: string;
  today: string;
  search: string;
  owner: "me" | null;
  due: "today" | null;
  canWrite: boolean;
}) {
  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId,
          module: "tasks",
        })}
      />
    );
  }

  const [result, members] = await Promise.all([
    listFollowUps(supabase, tenantId, {
      today,
      ownerId: owner === "me" ? userId : null,
      search,
      due,
    }),
    followUpAssignees(supabase),
  ]);

  if (!result.ok) {
    return (
      <PanelError failure={await logPageFailure(result.error, { tenantId, module: "tasks" })} />
    );
  }

  const ownerLabels = members.ok
    ? Object.fromEntries(members.data.map((member) => [member.id, member.label]))
    : {};
  const filtered = Boolean(search) || owner === "me" || due === "today";

  return (
    <>
      <p className="text-sm font-medium tabular-nums text-ink">
        {FOLLOW_UP_SUMMARY.open(result.data.total, result.data.overdue)}
      </p>
      {due === "today" && (
        <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
          <span>
            Showing: <span className="font-semibold">Due today or late</span>
          </span>
          <span className="text-muted">or</span>
          <Link
            href={followUpHref({ q: search, owner })}
            className="inline-flex min-h-11 items-center text-accent underline-offset-2 hover:underline"
          >
            clear the filter
          </Link>
        </p>
      )}

      <Card>
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3">
          <ViewSwitcher
            label="Follow-up owner"
            items={[
              { value: "all", label: "Everyone", href: followUpHref({ q: search, due }), isActive: owner === null },
              { value: "me", label: "Me", href: followUpHref({ q: search, owner: "me", due }), isActive: owner === "me" },
            ]}
          />
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <FollowUpSearch initial={search} />
            {filtered && (
              <Link href="/follow-ups" className="touch-target text-xs text-accent hover:underline">
                Clear
              </Link>
            )}
          </div>
        </header>
        <FollowUpsList
          rows={result.data.rows}
          total={result.data.total}
          overdue={result.data.overdue}
          today={today}
          ownerLabels={ownerLabels}
          canWrite={canWrite}
          filtered={filtered}
          clearHref="/follow-ups"
        />
      </Card>
    </>
  );
}

export default async function FollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; owner?: string; due?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "tasks" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role, userId } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "tasks");

  const params = await searchParams;
  const search = z.string().trim().max(80).catch("").parse(params.q);
  const owner = params.owner === "me" ? "me" : null;
  const due = params.due === "today" ? "today" : null;
  const today = dateInZone(new Date(), tenant.timezone ?? "UTC");

  return (
    <>
      <PageHeader
        title="Follow-ups"
        description="Every open task in one place, in the order it needs you."
        info={
          <InfoPopover
            title="Follow-ups"
            label="Follow-ups"
            body="This page gathers every open task. Overdue work comes first, then today, this week, later, and tasks with no due date. Mark a task done to clear it from the list, or snooze it to tomorrow."
          />
        }
      />

      <Suspense fallback={<PanelSkeleton label="Loading follow-ups" />}>
        <FollowUps
          tenantId={tenant.id}
          userId={userId}
          today={today}
          search={search}
          owner={owner}
          due={due}
          canWrite={can(role, "contacts.write")}
        />
      </Suspense>
    </>
  );
}
