"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dateInZone } from "@/lib/booking";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { recordActivity, userActor } from "@/lib/db/activity";
import { listCompanyChoices } from "@/lib/db/companies";
import { listContactChoices } from "@/lib/db/contacts";
import { listDealChoices } from "@/lib/db/opportunities";
import { addFollowUpDays } from "@/lib/follow-ups";
import { createTask, editTask, setTaskDone, snoozeTask } from "@/lib/db/tasks";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { getServerSupabase } from "@/lib/supabase/server";

const NOT_SAVED =
  "The task was not saved. Reload the page and try again. If it keeps happening, contact pr-axis.";

const NOT_CHANGED =
  "The task was not changed. Reload the page and try again. If it keeps happening, contact pr-axis.";

export type TaskActionResult = { error: string | null; id?: string };

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  await requireFeatureEnabled(session.data.tenant.id, "core_crm", "tasks");
  if (!can(session.data.role, "contacts.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot write tasks" } });
  }
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

async function caught(cause: unknown, fallback: string, tenantId?: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module: "tasks" });
  return cause.code === "CRM_UNAUTHORIZED" || cause.code === "CRM_VALIDATION_FAILED"
    ? userMessage(cause.code, fallback)
    : fallback;
}

const targetSchema = z.object({
  kind: z.enum(["person", "company", "deal", "project"]),
  id: z.uuid(),
});

const taskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().max(2000).nullable().default(null),
  owner: z.uuid().nullable().default(null),
  target: targetSchema.nullable().default(null),
});

export async function createTaskAction(input: unknown): Promise<TaskActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = taskSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "tasks" },
        ),
      };
    }

    const guarded = await guardAction(
      {
        scope: "task",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 4 * 1024,
        payload: parsed.data,
        timeoutMs: 15_000,
      },
      () =>
        createTask(supabase, tenantId!, {
          title: parsed.data.title,
          dueDate: parsed.data.dueDate,
          note: parsed.data.note,
          owner: parsed.data.owner,
          contactId: parsed.data.target?.kind === "person" ? parsed.data.target.id : null,
          companyId: parsed.data.target?.kind === "company" ? parsed.data.target.id : null,
          opportunityId: parsed.data.target?.kind === "deal" ? parsed.data.target.id : null,
          projectId: parsed.data.target?.kind === "project" ? parsed.data.target.id : null,
        }),
    );
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_SAVED, tenantId) };
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };

    revalidatePath("/tasks");
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function editTaskAction(
  taskId: string,
  version: string,
  input: unknown,
): Promise<TaskActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const id = z.uuid().safeParse(taskId);
    const revision = z.string().datetime({ offset: true }).safeParse(version);
    const parsed = taskSchema.safeParse(input);
    if (!id.success || !revision.success || !parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", {
            detail: { taskId: id.success ? undefined : "invalid", version: revision.success ? undefined : "invalid", issues: parsed.success ? undefined : parsed.error.issues },
          }),
          { tenantId, module: "tasks" },
        ),
      };
    }

    const guarded = await guardAction(
      {
        scope: "task",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 4 * 1024,
        payload: { taskId, version, task: parsed.data },
        timeoutMs: 15_000,
      },
      () => editTask(supabase, tenantId!, taskId, version, {
        title: parsed.data.title,
        dueDate: parsed.data.dueDate,
        note: parsed.data.note,
        owner: parsed.data.owner,
        contactId: parsed.data.target?.kind === "person" ? parsed.data.target.id : null,
        companyId: parsed.data.target?.kind === "company" ? parsed.data.target.id : null,
        opportunityId: parsed.data.target?.kind === "deal" ? parsed.data.target.id : null,
        projectId: parsed.data.target?.kind === "project" ? parsed.data.target.id : null,
      }),
    );
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_SAVED, tenantId) };
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };

    revalidatePath("/tasks");
    revalidatePath(`/tasks/${taskId}`);
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function setTaskDoneAction(
  taskId: string,
  done: boolean,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(taskId).success || !z.boolean().safeParse(done).success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { field: "task" } }),
          { tenantId, module: "tasks" },
        ),
      };
    }

    const guarded = await guardAction(
      {
        scope: "task",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 1024,
        payload: { taskId, done },
        timeoutMs: 15_000,
      },
      () => setTaskDone(supabase, session.tenant.id, taskId, done),
    );
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_CHANGED, tenantId) };
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_CHANGED, tenantId) };

    if (done) {
      await recordActivity({
        tenantId,
        actor: userActor(session),
        action: "task.completed",
        targetType: "task",
        targetLabel: result.data.title,
        targetId: result.data.id,
      });
    }

    revalidatePath("/tasks");
    revalidatePath(`/tasks/${taskId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, NOT_CHANGED, tenantId) };
  }
}

/** Moves the due day to tomorrow in the business time zone and keeps the task open. */
export async function snoozeTaskAction(taskId: string): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(taskId).success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { field: "task" } }),
          { tenantId, module: "tasks" },
        ),
      };
    }
    const dueDate = addFollowUpDays(dateInZone(new Date(), session.tenant.timezone ?? "UTC"), 1);

    const guarded = await guardAction(
      {
        scope: "task",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 1024,
        payload: { taskId, dueDate },
        timeoutMs: 15_000,
      },
      () => snoozeTask(supabase, tenantId!, taskId, dueDate),
    );
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_CHANGED, tenantId) };
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_CHANGED, tenantId) };

    revalidatePath("/tasks");
    revalidatePath("/follow-ups");
    revalidatePath(`/tasks/${taskId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, NOT_CHANGED, tenantId) };
  }
}

/** One picker for a person, a company or a deal, labelled by its kind. */
export async function searchTaskTargets(input: string) {
  try {
    const search = z.string().trim().max(120).parse(input);
    const { session, supabase } = await context();
    const tenantId = session.tenant.id;
    const [people, companies, deals] = await Promise.all([
      listContactChoices(supabase, tenantId, search),
      listCompanyChoices(supabase, tenantId, search),
      listDealChoices(supabase, tenantId, search),
    ]);
    const failure = [people, companies, deals].find((result) => !result.ok);
    if (failure && !failure.ok) throw failure.error;

    const options = [
      ...(people.ok ? people.data.slice(0, 8) : []).map((row) => ({
        id: `person:${row.id}`,
        label: row.name,
        description: "Person",
      })),
      ...(companies.ok ? companies.data.slice(0, 8) : []).map((row) => ({
        id: `company:${row.id}`,
        label: row.name,
        description: "Company",
      })),
      ...(deals.ok ? deals.data.slice(0, 8) : []).map((row) => ({
        id: `deal:${row.id}`,
        label: row.title,
        description: "Deal",
      })),
    ];
    return { options };
  } catch (cause) {
    return { error: await caught(cause, "The list could not load. Reopen it and try again.") };
  }
}
