import type { Metadata } from "next";
import { History as HistoryIcon } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { TaskActions } from "@/components/client/tasks/TaskActions";
import { TaskDetails } from "@/components/client/tasks/TaskDetails";
import { TaskHistory } from "@/components/client/tasks/TaskHistory";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { Card, CardHeader } from "@/components/ui/Card";
import { can, isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledFeatureKeys } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { followUpAssignees } from "@/lib/db/follow-up";
import { getTask, listTaskHistory, TASK_PAGE_SIZE } from "@/lib/db/tasks";
import { getTaskTimeSummary } from "@/lib/db/time-entries";
import { featureKey } from "@/lib/modules";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Task details" };

export default async function TaskDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    return <PageError failure={await logPageFailure(session.error, { module: "tasks" })} />;
  }
  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "tasks");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const query = await searchParams;
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(query.page);
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <PanelError failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), { tenantId: tenant.id, module: "tasks" })} />;
  }

  const taskResult = await getTask(supabase, tenant.id, id);
  if (!taskResult.ok) {
    return <PanelError failure={await logPageFailure(taskResult.error, { tenantId: tenant.id, module: "tasks" })} />;
  }
  if (!taskResult.data) notFound();

  const features = await getEnabledFeatureKeys(tenant.id);
  const canTrackTime = features.includes(featureKey("core_crm", "projects"));
  const [history, members, timeSummary] = await Promise.all([
    listTaskHistory(supabase, tenant.id, { taskId: id, page }),
    followUpAssignees(supabase),
    canTrackTime ? getTaskTimeSummary(supabase, tenant.id, id) : Promise.resolve(null),
  ]);
  if (timeSummary && !timeSummary.ok) {
    return (
      <PanelError
        failure={await logPageFailure(timeSummary.error, { tenantId: tenant.id, module: "tasks" })}
      />
    );
  }
  const loggedTime = timeSummary && timeSummary.ok ? timeSummary.data : null;
  const pages = history.ok ? Math.ceil(history.data.total / TASK_PAGE_SIZE) : 0;
  const historyHref = (index: number) => index > 1 ? `/tasks/${id}?page=${index}` : `/tasks/${id}`;
  if (history.ok && page > pages && page > 1) redirect(historyHref(Math.max(1, pages)));

  const task = taskResult.data;
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const owners = members.ok ? members.data : [];

  return (
    <>
      <PageHeader
        title={task.title}
        description="Task details and a permanent record of its changes."
        backHref="/tasks"
        breadcrumbs={[{ label: "Tasks", href: "/tasks" }, { label: task.title }]}
        info={<InfoPopover title="Task details" label="Task details" body="Review the task, update its owner or due date, and see who changed it over time." />}
        actions={members.ok ? (
          <TaskActions
            task={task}
            today={dateInZone(new Date(), timeZone)}
            owners={owners}
            canWrite={can(role, "contacts.write")}
          />
        ) : null}
      />
      {!members.ok ? <PanelError failure={await logPageFailure(members.error, { tenantId: tenant.id, module: "tasks" })} /> : null}

      <TaskDetails
        task={task}
        ownerLabel={task.owner ? owners.find((owner) => owner.id === task.owner)?.label ?? "Owner unavailable" : null}
        timeZone={timeZone}
        loggedTime={loggedTime}
        canWrite={can(role, "contacts.write")}
      />

      <Card className="mt-4">
        <CardHeader title="Activity history" icon={<HistoryIcon aria-hidden className="size-4" />} description="Newest first. Each event shows who made the change and when." />
        {history.ok ? (
          <TaskHistory events={history.data.rows} timeZone={timeZone} />
        ) : (
          <PanelError failure={await logPageFailure(history.error, { tenantId: tenant.id, module: "tasks" })} />
        )}
        {pages > 1 ? (
          <footer className="flex justify-center border-t border-hairline py-3 text-xs">
            <Pagination page={page} pages={pages} href={historyHref} label="Task activity pages" />
          </footer>
        ) : null}
      </Card>
    </>
  );
}
