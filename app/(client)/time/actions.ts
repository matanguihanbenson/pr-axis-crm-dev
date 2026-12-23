"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import {
  companyInBusiness,
  contactInBusiness,
  createTimeEntry,
  deleteTimeEntry,
  findProjectForTime,
  findTaskForTime,
  getProjectTimePage,
  getRunningTimer,
  insertRunningTimer,
  stopTimer,
} from "@/lib/db/time-entries";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import {
  TIME_REFUSED,
  isValidDateString,
  normalizeNote,
  parseDuration,
  startTimerDecision,
  weekStartDate,
  type RunningTimer,
} from "@/lib/time-entries";
import { getServerSupabase } from "@/lib/supabase/server";

const NOT_SAVED =
  "The time was not saved. Reload the page and try again. If it keeps happening, contact pr-axis.";
const NOT_CHANGED =
  "The time entry was not changed. Reload the page and try again. If it keeps happening, contact pr-axis.";

export type TimerActionResult = {
  error: string | null;
  needsConfirm?: boolean;
  runningTaskTitle?: string | null;
  timer?: RunningTimer;
};

export type StopTimerActionResult = {
  error: string | null;
  id?: string;
  taskId?: string | null;
  projectId?: string | null;
  minutes?: number;
  spentOn?: string;
};

export type LogTimeActionResult = {
  error: string | null;
  id?: string;
  minutes?: number;
  spentOn?: string;
  note?: string | null;
};

export type LoadTimeActionResult = {
  error: string | null;
  entries?: import("@/lib/time-entries").TimeEntryRow[];
  hasMore?: boolean;
};

export type DeleteTimeActionResult = {
  error: string | null;
  id?: string;
};

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  await requireFeatureEnabled(session.data.tenant.id, "core_crm", "projects");
  if (!isClientRole(session.data.role) || !can(session.data.role, "contacts.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot track time" } });
  }
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

async function caught(cause: unknown, fallback: string, tenantId?: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module: "projects" });
  if (cause.code === "CRM_VALIDATION_FAILED") {
    const publicMessage = cause.detail.publicMessage;
    const reason = cause.detail.reason;
    if (typeof publicMessage === "string" && publicMessage.trim()) return publicMessage;
    if (typeof reason === "string" && reason.trim()) return reason;
  }
  if (cause.code === "CRM_UNAUTHORIZED") return userMessage(cause.code, fallback);
  return fallback;
}

function timeZoneOf(session: { tenant: { timezone: string | null } }): string {
  return session.tenant.timezone ?? "Asia/Manila";
}

/** Every surface that shows logged hours, so a cached page never shows old totals. */
function revalidateTimeSurfaces(options: {
  taskIds?: Array<string | null | undefined>;
  projectIds?: Array<string | null | undefined>;
} = {}): void {
  revalidatePath("/tasks");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  revalidatePath("/contacts/[id]", "page");
  for (const taskId of new Set(options.taskIds ?? [])) {
    if (taskId) revalidatePath(`/tasks/${taskId}`);
  }
  for (const projectId of new Set(options.projectIds ?? [])) {
    if (projectId) revalidatePath(`/projects/${projectId}`);
  }
}

const startSchema = z.object({
  taskId: z.uuid(),
  stopExisting: z.boolean().optional().default(false),
});

type StartOutcome =
  | {
      ok: true;
      data: RunningTimer;
      projectId: string | null;
      stoppedTaskId?: string | null;
      stoppedProjectId?: string | null;
    }
  | { ok: false; error: AppError; needsConfirm?: boolean; runningTaskTitle?: string | null };

export async function startTimerAction(input: unknown): Promise<TimerActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = startSchema.safeParse(input);
    if (!parsed.success) {
      return { error: TIME_REFUSED.task };
    }

    const guarded = await guardAction<StartOutcome>(
      {
        scope: "time-timer",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: parsed.data,
        timeoutMs: 15_000,
      },
      async (): Promise<StartOutcome> => {
        const task = await findTaskForTime(supabase, tenantId!, parsed.data.taskId);
        if (!task.ok) return { ok: false, error: task.error };
        if (!task.data) {
          return {
            ok: false,
            error: new AppError("CRM_VALIDATION_FAILED", {
              detail: { publicMessage: TIME_REFUSED.task, reason: TIME_REFUSED.task },
              message: TIME_REFUSED.task,
            }),
          };
        }
        const taskRow = task.data;

        const running = await getRunningTimer(supabase, tenantId!, session.userId);
        if (!running.ok) return { ok: false, error: running.error };
        const existing = running.data;
        const decision = startTimerDecision(
          existing ? { taskId: existing.taskId, taskTitle: existing.taskTitle } : null,
          { taskId: taskRow.id, taskTitle: taskRow.title },
        );
        if (decision.kind === "already") {
          return {
            ok: false,
            error: new AppError("CRM_VALIDATION_FAILED", {
              detail: { publicMessage: decision.message, reason: decision.message },
              message: decision.message,
            }),
          };
        }
        if (decision.kind === "confirm" && !parsed.data.stopExisting) {
          const line = decision.message;
          return {
            ok: false,
            error: new AppError("CRM_VALIDATION_FAILED", {
              detail: { publicMessage: line, reason: line },
              message: line,
            }),
            needsConfirm: true,
            runningTaskTitle: decision.existingTaskTitle,
          };
        }

        const timeZone = timeZoneOf(session);
        const now = new Date();
        let stoppedTaskId: string | null = null;
        let stoppedProjectId: string | null = null;
        if (existing && decision.kind === "confirm") {
          const stopped = await stopTimer(supabase, tenantId!, existing.id, session.userId, now, timeZone);
          if (!stopped.ok) return { ok: false, error: stopped.error };
          stoppedTaskId = stopped.data.taskId;
          stoppedProjectId = stopped.data.projectId;
        }

        const inserted = await insertRunningTimer(supabase, tenantId!, {
          userId: session.userId,
          projectId: taskRow.projectId,
          taskId: taskRow.id,
          contactId: taskRow.contactId,
          companyId: taskRow.companyId,
          spentOn: dateInZone(now, timeZone),
          startedAt: now.toISOString(),
        });
        if (!inserted.ok) return { ok: false, error: inserted.error };
        return {
          ok: true,
          data: { ...inserted.data, taskTitle: taskRow.title },
          projectId: taskRow.projectId,
          stoppedTaskId,
          stoppedProjectId,
        };
      },
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_CHANGED, tenantId) };
    }
    const value = guarded.value;
    if (!value.ok) {
      if (value.needsConfirm) {
        return {
          error: await caught(value.error, NOT_CHANGED, tenantId),
          needsConfirm: true,
          runningTaskTitle: value.runningTaskTitle ?? null,
        };
      }
      return { error: await caught(value.error, NOT_CHANGED, tenantId) };
    }

    revalidateTimeSurfaces({
      taskIds: [parsed.data.taskId, value.stoppedTaskId],
      projectIds: [value.projectId, value.stoppedProjectId],
    });
    return { error: null, timer: value.data };
  } catch (cause) {
    return { error: await caught(cause, NOT_CHANGED, tenantId) };
  }
}

export async function stopTimerAction(entryId: string): Promise<StopTimerActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(entryId).success) return { error: TIME_REFUSED.entry };

    const guarded = await guardAction(
      {
        scope: "time-timer",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 1024,
        payload: { entryId },
        timeoutMs: 15_000,
      },
      () => stopTimer(supabase, tenantId!, entryId, session.userId, new Date(), timeZoneOf(session)),
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_CHANGED, tenantId) };
    }
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_CHANGED, tenantId) };

    revalidateTimeSurfaces({
      taskIds: [result.data.taskId],
      projectIds: [result.data.projectId],
    });
    return {
      error: null,
      id: result.data.id,
      taskId: result.data.taskId,
      projectId: result.data.projectId,
      minutes: result.data.minutes,
      spentOn: result.data.spentOn,
    };
  } catch (cause) {
    return { error: await caught(cause, NOT_CHANGED, tenantId) };
  }
}

const logSchema = z.object({
  projectId: z.uuid().nullable().optional().default(null),
  taskId: z.uuid().nullable().optional().default(null),
  contactId: z.uuid().nullable().optional().default(null),
  companyId: z.uuid().nullable().optional().default(null),
  duration: z.string().max(40),
  spentOn: z.string().max(10),
  note: z.string().max(2000).nullable().optional().default(null),
});

export async function logTimeAction(input: unknown): Promise<LogTimeActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = logSchema.safeParse(input);
    if (!parsed.success) return { error: NOT_SAVED };

    const duration = parseDuration(parsed.data.duration);
    if (!duration.ok) return { error: duration.error };
    if (!isValidDateString(parsed.data.spentOn)) return { error: TIME_REFUSED.date };
    const note = normalizeNote(parsed.data.note);
    if (!note.ok) return { error: note.error };
    if (!parsed.data.projectId && !parsed.data.taskId) return { error: TIME_REFUSED.target };

    const guarded = await guardAction(
      {
        scope: "time-log",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 4 * 1024,
        payload: parsed.data,
        timeoutMs: 15_000,
      },
      async () => {
        let projectId: string | null = parsed.data.projectId;
        let taskId: string | null = parsed.data.taskId;
        let contactId: string | null = null;
        let companyId: string | null = null;

        if (parsed.data.contactId) {
          const contactOk = await contactInBusiness(supabase, tenantId!, parsed.data.contactId);
          if (!contactOk.ok) return { ok: false as const, error: contactOk.error };
          if (!contactOk.data) {
            return { ok: false as const, error: new AppError("CRM_VALIDATION_FAILED", { detail: { publicMessage: TIME_REFUSED.contact, reason: TIME_REFUSED.contact }, message: TIME_REFUSED.contact }) };
          }
        }
        if (parsed.data.companyId) {
          const companyOk = await companyInBusiness(supabase, tenantId!, parsed.data.companyId);
          if (!companyOk.ok) return { ok: false as const, error: companyOk.error };
          if (!companyOk.data) {
            return { ok: false as const, error: new AppError("CRM_VALIDATION_FAILED", { detail: { publicMessage: TIME_REFUSED.company, reason: TIME_REFUSED.company }, message: TIME_REFUSED.company }) };
          }
        }

        if (taskId) {
          const task = await findTaskForTime(supabase, tenantId!, taskId);
          if (!task.ok) return task;
          if (!task.data) {
            return { ok: false as const, error: new AppError("CRM_VALIDATION_FAILED", { detail: { publicMessage: TIME_REFUSED.task }, message: TIME_REFUSED.task }) };
          }
          if (projectId && task.data.projectId !== projectId) {
            return { ok: false as const, error: new AppError("CRM_VALIDATION_FAILED", { detail: { publicMessage: TIME_REFUSED.taskProject }, message: TIME_REFUSED.taskProject }) };
          }
          projectId = task.data.projectId;
          contactId = task.data.contactId;
          companyId = task.data.companyId;
        }

        if (projectId) {
          const project = await findProjectForTime(supabase, tenantId!, projectId);
          if (!project.ok) return project;
          if (!project.data) {
            return { ok: false as const, error: new AppError("CRM_VALIDATION_FAILED", { detail: { publicMessage: TIME_REFUSED.project }, message: TIME_REFUSED.project }) };
          }
          contactId = contactId ?? project.data.contactId;
          companyId = companyId ?? project.data.companyId;
        }
        contactId = contactId ?? parsed.data.contactId;
        companyId = companyId ?? parsed.data.companyId;

        return createTimeEntry(supabase, tenantId!, {
          userId: session.userId,
          projectId,
          taskId,
          contactId,
          companyId,
          note: note.note,
          minutes: duration.minutes,
          spentOn: parsed.data.spentOn,
        });
      },
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_SAVED, tenantId) };
    }
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };

    revalidateTimeSurfaces({
      taskIds: [parsed.data.taskId],
      projectIds: [result.data.projectId],
    });
    return {
      error: null,
      id: result.data.id,
      minutes: duration.minutes,
      spentOn: parsed.data.spentOn,
      note: note.note,
    };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function loadProjectTimeAction(
  projectId: string,
  offset: number,
): Promise<LoadTimeActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(projectId).success) return { error: TIME_REFUSED.project };
    const safeOffset = z.coerce.number().int().min(0).max(100_000).catch(0).parse(offset);
    const weekStart = weekStartDate(dateInZone(new Date(), timeZoneOf(session)));
    const result = await getProjectTimePage(supabase, tenantId, {
      projectId,
      weekStart,
      limit: 20,
      offset: safeOffset,
    });
    if (!result.ok) return { error: await caught(result.error, NOT_CHANGED, tenantId) };
    return { error: null, entries: result.data.entries, hasMore: result.data.hasMore };
  } catch (cause) {
    return { error: await caught(cause, NOT_CHANGED, tenantId) };
  }
}

export async function deleteTimeEntryAction(entryId: string): Promise<DeleteTimeActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(entryId).success) return { error: TIME_REFUSED.entry };

    const guarded = await guardAction(
      {
        scope: "time-delete",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 1024,
        payload: { entryId },
        timeoutMs: 15_000,
      },
      () =>
        deleteTimeEntry(supabase, tenantId!, entryId, {
          userId: session.userId,
          isOwner: session.role === "client_admin",
        }),
    );
    if (!guarded.ok) {
      return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_CHANGED, tenantId) };
    }
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_CHANGED, tenantId) };

    revalidateTimeSurfaces({
      taskIds: [result.data.taskId],
      projectIds: [result.data.projectId],
    });
    return { error: null, id: result.data.id };
  } catch (cause) {
    return { error: await caught(cause, NOT_CHANGED, tenantId) };
  }
}
