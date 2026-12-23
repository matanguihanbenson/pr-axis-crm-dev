import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { History as HistoryIcon } from "lucide-react";
import { TaskForm } from "@/components/client/tasks/TaskForm";
import { TaskList } from "@/components/client/tasks/TaskList";
import { TaskHistory } from "@/components/client/tasks/TaskHistory";
import { PageError, PanelError } from "@/components/shared/PageError";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Pagination } from "@/components/shared/Pagination";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession, getEnabledFeatureKeys } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { getContact } from "@/lib/db/contacts";
import { followUpAssignees } from "@/lib/db/follow-up";
import { TASK_PAGE_SIZE, listTaskHistory, listTasks } from "@/lib/db/tasks";
import { getRunningTimer } from "@/lib/db/time-entries";
import { featureKey } from "@/lib/modules";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ person?: string; view?: string; page?: string }>;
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
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = dateInZone(new Date(), timeZone);
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const mode = z.enum(["open", "history"]).catch("open").parse(params.view);
  function href(view: "open" | "history", index = 1, person = personId) {
    const search = new URLSearchParams();
    if (person) search.set("person", person);
    if (view !== "open") search.set("view", view);
    if (index > 1) search.set("page", String(index));
    return search.size ? `/tasks?${search}` : "/tasks";
  }

  const features = await getEnabledFeatureKeys(tenant.id);
  const canTrackTime = features.includes(featureKey("core_crm", "projects"));
  const [openTasks, doneTasks, historyEvents, members, person, running] = await Promise.all([
    mode === "history" ? Promise.resolve(null) : listTasks(supabase, tenant.id, { personId, page }),
    mode === "history" ? Promise.resolve(null) : listTasks(supabase, tenant.id, { personId, history: true }),
    mode === "history" ? listTaskHistory(supabase, tenant.id, { personId, page }) : Promise.resolve(null),
    followUpAssignees(supabase),
    personId ? getContact(supabase, tenant.id, personId) : Promise.resolve(null),
    mode === "history" || !canTrackTime
      ? Promise.resolve(null)
      : getRunningTimer(supabase, tenant.id, session.data.userId),
  ]);

  if (running && !running.ok) {
    return (
      <PanelError
        failure={await logPageFailure(running.error, { tenantId: tenant.id, module: "tasks" })}
      />
    );
  }
  const runningTimer = running && running.ok ? running.data : null;

  if (personId && person && !person.ok) {
    return (
      <PanelError
        failure={await logPageFailure(person.error, { tenantId: tenant.id, module: "tasks" })}
      />
    );
  }
  if (personId && person && person.ok && !person.data) notFound();
  const personRow = person && person.ok ? person.data : null;

  const canWrite = can(role, "contacts.write");
  const total = mode === "history"
    ? historyEvents?.ok ? historyEvents.data.total : undefined
    : openTasks?.ok ? openTasks.data.total : undefined;
  const pages = total === undefined ? 0 : Math.ceil(total / TASK_PAGE_SIZE);
  if (total !== undefined && page > 1 && page > pages) redirect(href(mode, Math.max(1, pages)));
  const owners = members.ok ? members.data.map(({ id, label }) => ({ id, label })) : [];

  return (
    <>
      <PageHeader
        title="Tasks"
        description="What to do today, and who owns it."
        info={<InfoPopover title="Tasks" body="Open tasks are grouped by when they are due, with Done closed below. Reopen a done task to move it back to its due group. Activity records when a task was created, assigned, edited, completed or reopened, and who made the change." />}
        actions={canWrite && members.ok ? (
          <TaskForm
            today={today}
            owners={owners}
            openHref={href("open")}
            person={personRow ? { id: `person:${personRow.id}`, label: personRow.name } : undefined}
          />
        ) : null}
      />
      {!members.ok && <PanelError failure={await logPageFailure(members.error, { tenantId: tenant.id, module: "tasks" })} />}
      <Card>
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3">
          <ViewSwitcher label="Task lists" items={[
            { value: "open", label: "Open", href: href("open"), isActive: mode === "open" },
            { value: "history", label: "Activity", href: href("history"), isActive: mode === "history" },
          ]} />
          {personRow && (
            <p className="text-xs wrap-anywhere text-ink">
              Tasks for <Link className="font-medium text-accent" href={`/contacts/${personRow.id}`}>{personRow.name}</Link>
              <Link className="ml-3 underline" href={href(mode, 1, "")}>Show all tasks</Link>
            </p>
          )}
          {total !== undefined && (
            <p className="text-xs tabular-nums text-muted">
              {total} {mode === "history" ? "events · Newest first" : "open · By due date"}
            </p>
          )}
        </header>
        {mode === "history" && historyEvents?.ok ? (
          <>
            <CardHeader title="Task activity" icon={<HistoryIcon className="size-4" aria-hidden />} description="Created, assigned, edited, completed and reopened events, with the person and time." />
            <TaskHistory events={historyEvents.data.rows} timeZone={timeZone} showTasks />
          </>
        ) : mode === "history" && historyEvents && !historyEvents.ok ? (
          <PanelError failure={await logPageFailure(historyEvents.error, { tenantId: tenant.id, module: "tasks" })} />
        ) : openTasks?.ok && doneTasks?.ok ? (
          <TaskList
            key={href(mode, page)}
            tasks={[...openTasks.data.rows, ...doneTasks.data.rows]}
            doneTotal={doneTasks.data.total}
            today={today}
            timeZone={timeZone}
            canWrite={canWrite}
            ownerLabels={Object.fromEntries(owners.map(({ id, label }) => [id, label]))}
            runningTimer={runningTimer}
            canTrackTime={canTrackTime}
          />
        ) : (
          <PanelError
            failure={await logPageFailure(
              openTasks && !openTasks.ok
                ? openTasks.error
                : doneTasks && !doneTasks.ok
                  ? doneTasks.error
                  : new AppError("CRM_PAGE_LOAD_FAILED"),
              { tenantId: tenant.id, module: "tasks" },
            )}
          />
        )}
        {pages > 1 && (
          <footer className="flex justify-center border-t border-hairline py-3 text-xs">
            <Pagination page={page} pages={pages} href={(p) => href(mode, p)} />
          </footer>
        )}
      </Card>
    </>
  );
}
