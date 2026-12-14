import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { TaskForm } from "@/components/client/tasks/TaskForm";
import { TaskList } from "@/components/client/tasks/TaskList";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { getContact } from "@/lib/db/contacts";
import { followUpAssignees } from "@/lib/db/follow-up";
import { TASK_EMPTY, listTasks } from "@/lib/db/tasks";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ person?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "tasks" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "tasks");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "tasks",
        })}
      />
    );
  }

  const params = await searchParams;
  const personId = z.uuid().safeParse(params.person).success ? params.person : undefined;
  const today = dateInZone(new Date(), tenant.timezone ?? "UTC");

  const [tasks, members, person] = await Promise.all([
    listTasks(supabase, tenant.id, { personId }),
    followUpAssignees(supabase),
    personId ? getContact(supabase, tenant.id, personId) : Promise.resolve(null),
  ]);

  if (personId && person && !person.ok) {
    return (
      <PanelError
        failure={await logPageFailure(person.error, { tenantId: tenant.id, module: "tasks" })}
      />
    );
  }
  if (personId && person && person.ok && !person.data) notFound();
  const personRow = person && person.ok ? person.data : null;

  return (
    <>
      <PageHeader
        title="Tasks"
        description="What to do today, and who owns it."
        backHref={personId ? "/tasks" : undefined}
        breadcrumbs={
          personId
            ? [{ label: "Tasks", href: "/tasks" }, { label: personRow?.name ?? "Not found" }]
            : undefined
        }
      />

      <div className="space-y-4">
        {personRow ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-hairline bg-surface px-4 py-3">
            <p className="text-sm text-ink">
              Tasks for <span className="font-medium">{personRow.name}</span>
            </p>
            <Link href="/tasks" className="text-xs text-accent underline-offset-2 hover:underline">
              Show all tasks
            </Link>
          </div>
        ) : null}

        {!personId ? (
          <TaskForm
            today={today}
            owners={members.ok ? members.data.map((row) => ({ id: row.id, label: row.label })) : []}
          />
        ) : null}

        {tasks.ok ? (
          tasks.data.length === 0 && personId ? (
            <p className="text-sm text-muted">{TASK_EMPTY.person}</p>
          ) : (
            <TaskList
              tasks={tasks.data}
              today={today}
              ownerLabels={Object.fromEntries(
                members.ok ? members.data.map((row) => [row.id, row.label]) : [],
              )}
            />
          )
        ) : (
          <PanelError
            failure={await logPageFailure(tasks.error, {
              tenantId: tenant.id,
              module: "tasks",
            })}
          />
        )}
      </div>
    </>
  );
}
