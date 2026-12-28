import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { dateInZone } from "@/lib/booking";
import { AppError } from "@/lib/errors";
import {
  TIME_COPY,
  TIME_REFUSED,
  deleteTimeEntryRefusal,
  elapsedMinutes,
  emptyProjectTime,
  emptyTaskTime,
  projectTimeTotalsByProject,
  type ProjectTimeData,
  type ProjectTimeTotals,
  type RunningTimer,
  type TaskTimeData,
  type TimeEntryRow,
} from "@/lib/time-entries";
import { query, type Result } from "./result";

type RawRunning = {
  id?: unknown;
  task_id?: unknown;
  task_title?: unknown;
  started_at?: unknown;
  created_at?: unknown;
  task?: { title?: unknown } | Array<{ title?: unknown }> | null;
};

type RawTimeEntry = {
  id?: unknown;
  minutes?: unknown;
  spent_on?: unknown;
  note?: unknown;
  created_by?: unknown;
  creator_label?: unknown;
  task_id?: unknown;
  task_title?: unknown;
};

type RawProjectTime = {
  total_minutes?: unknown;
  week_minutes?: unknown;
  has_more?: unknown;
  entries?: unknown;
  running?: unknown;
};

type RawTaskTime = {
  total_minutes?: unknown;
  running?: unknown;
};

type RawProjectTimeRow = {
  project_id?: unknown;
  minutes?: unknown;
  spent_on?: unknown;
};

type RawTaskTimeRow = {
  id: string;
  title: string;
  project_id: string | null;
  contact_id: string | null;
  company_id: string | null;
  project:
    | { contact_id: string | null; company_id: string | null }
    | Array<{ contact_id: string | null; company_id: string | null }>
    | null;
};

export type TaskTimeContext = {
  id: string;
  title: string;
  projectId: string | null;
  contactId: string | null;
  companyId: string | null;
};

export type ProjectTimeContext = {
  id: string;
  contactId: string | null;
  companyId: string | null;
};

export type StopTimerResult = {
  id: string;
  taskId: string | null;
  projectId: string | null;
  minutes: number;
  spentOn: string;
};

export type DeleteTimeEntryResult = {
  id: string;
  taskId: string | null;
  projectId: string | null;
};

function validationError(message: string): AppError {
  return new AppError("CRM_VALIDATION_FAILED", {
    detail: { reason: message, publicMessage: message },
    message,
  });
}

function plainTimeError(error: AppError): AppError {
  const thrown = typeof error.detail.thrown === "string" ? error.detail.thrown.trim() : "";
  const marker = "CRM_VALIDATION_FAILED: ";
  const at = thrown.indexOf(marker);
  const message =
    at >= 0
      ? thrown.slice(at + marker.length).trim()
      : error.detail.databaseCode === "P0001"
        ? thrown
        : "";
  if (!message) {
    if (error.detail.databaseCode === "23505") return validationError(TIME_REFUSED.oneTimerRace);
    return error;
  }
  return validationError(message);
}

function toNumber(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function toObject(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function mapRunning(raw: unknown): RunningTimer | null {
  const value = toObject(raw);
  if (!value) return null;
  const id = typeof value.id === "string" ? value.id : null;
  const startedAt =
    typeof value.started_at === "string"
      ? value.started_at
      : typeof value.created_at === "string"
        ? value.created_at
        : null;
  if (!id || !startedAt) return null;
  return {
    id,
    taskId: typeof value.task_id === "string" ? value.task_id : null,
    taskTitle: typeof value.task_title === "string" ? value.task_title : null,
    startedAt,
  };
}

function mapEntry(raw: RawTimeEntry): TimeEntryRow | null {
  const id = typeof raw.id === "string" ? raw.id : null;
  if (!id) return null;
  const minutes = toNumber(raw.minutes);
  const spentOn = typeof raw.spent_on === "string" ? raw.spent_on : null;
  if (!spentOn) return null;
  return {
    id,
    minutes,
    spentOn,
    note: typeof raw.note === "string" && raw.note ? raw.note : null,
    createdBy: typeof raw.created_by === "string" ? raw.created_by : null,
    creatorLabel:
      typeof raw.creator_label === "string" && raw.creator_label.trim()
        ? raw.creator_label.trim()
        : TIME_COPY.formerMember,
    taskId: typeof raw.task_id === "string" ? raw.task_id : null,
    taskTitle: typeof raw.task_title === "string" ? raw.task_title : null,
  };
}

function mapProjectTime(raw: RawProjectTime | null): ProjectTimeData {
  if (!raw) return emptyProjectTime();
  const entries = Array.isArray(raw.entries)
    ? raw.entries
        .map((entry) => (entry && typeof entry === "object" ? mapEntry(entry as RawTimeEntry) : null))
        .filter((entry): entry is TimeEntryRow => entry !== null)
    : [];
  return {
    totalMinutes: Math.max(0, toNumber(raw.total_minutes)),
    weekMinutes: Math.max(0, toNumber(raw.week_minutes)),
    hasMore: raw.has_more === true,
    entries,
    running: mapRunning(raw.running),
  };
}

function mapTaskTime(raw: RawTaskTime | null): TaskTimeData {
  if (!raw) return emptyTaskTime();
  return {
    totalMinutes: Math.max(0, toNumber(raw.total_minutes)),
    running: mapRunning(raw.running),
  };
}

function firstTaskRelation(raw: RawRunning): { title?: unknown } | null {
  if (!raw.task) return null;
  return Array.isArray(raw.task) ? (raw.task[0] ?? null) : raw.task;
}

/** The signed-in person's running timer in this business, or null. */
export async function getRunningTimer(
  supabase: SupabaseClient,
  tenantId: string,
  userId: string,
): Promise<Result<RunningTimer | null>> {
  if (!z.uuid().safeParse(userId).success) return { ok: true, data: null };
  const result = await query<RawRunning | null>(() =>
    supabase
      .from("time_entries")
      .select("id, task_id, started_at, created_at, task:tasks(title)")
      .eq("tenant_id", tenantId)
      .eq("created_by", userId)
      .is("minutes", null)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle<RawRunning>(),
  );
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  if (!result.data) return { ok: true, data: null };
  const task = firstTaskRelation(result.data);
  const mapped = mapRunning({
    id: result.data.id,
    task_id: result.data.task_id,
    task_title: task?.title,
    started_at: result.data.started_at,
    created_at: result.data.created_at,
  });
  return { ok: true, data: mapped };
}

export type RunningTimerRow = {
  id: string;
  taskId: string | null;
  taskTitle: string | null;
  projectId: string | null;
  projectName: string | null;
  createdBy: string | null;
  startedAt: string;
};

type RawRunningTimerRow = {
  id: string;
  task_id: string | null;
  project_id: string | null;
  created_by: string | null;
  started_at: string;
  task:
    | { title?: string | null; project?: { name?: string | null } | Array<{ name?: string | null }> | null }
    | Array<{ title?: string | null; project?: { name?: string | null } | Array<{ name?: string | null }> | null }>
    | null;
  project: { name?: string | null } | Array<{ name?: string | null }> | null;
};

function oneRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/** Every running timer in the business, or one person's when userId is given. */
export async function listRunningTimers(
  supabase: SupabaseClient,
  tenantId: string,
  options: { userId?: string } = {},
): Promise<Result<RunningTimerRow[]>> {
  const result = await query<RawRunningTimerRow[]>(async () => {
    let request = supabase
      .from("time_entries")
      .select(
        "id, task_id, project_id, created_by, started_at, project:projects(name), task:tasks(title, project:projects(name))",
      )
      .eq("tenant_id", tenantId)
      .is("minutes", null);
    if (options.userId) request = request.eq("created_by", options.userId);
    const { data, error } = await request
      .order("started_at", { ascending: true })
      .order("id", { ascending: true });
    return { data: (data ?? []) as unknown as RawRunningTimerRow[], error };
  });
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  return {
    ok: true,
    data: result.data.map((row) => {
      const task = oneRelation(row.task);
      const project = oneRelation(row.project) ?? oneRelation(task?.project ?? null);
      return {
        id: row.id,
        taskId: row.task_id,
        taskTitle: task?.title ?? null,
        projectId: row.project_id,
        projectName: project?.name ?? null,
        createdBy: row.created_by,
        startedAt: row.started_at,
      };
    }),
  };
}

/** One added query for the task panel: total minutes and the running timer. */
export async function getTaskTimeSummary(
  supabase: SupabaseClient,
  tenantId: string,
  taskId: string,
): Promise<Result<TaskTimeData>> {
  if (!z.uuid().safeParse(taskId).success) return { ok: true, data: emptyTaskTime() };
  const result = await query<RawTaskTime | null>(async () => {
    const { data, error } = await supabase.rpc("time_entries_task_summary", { p_task: taskId });
    if (error) return { data: null, error };
    const raw = toObject(data) as RawTaskTime | null;
    return { data: raw, error: null };
  });
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  return { ok: true, data: mapTaskTime(result.data) };
}

/** One added query for the project page: totals, newest entries and running. */
export async function getProjectTimePage(
  supabase: SupabaseClient,
  tenantId: string,
  options: { projectId: string; weekStart: string; limit?: number; offset?: number },
): Promise<Result<ProjectTimeData>> {
  if (!z.uuid().safeParse(options.projectId).success) {
    return { ok: true, data: emptyProjectTime() };
  }
  const result = await query<RawProjectTime | null>(async () => {
    const { data, error } = await supabase.rpc("time_entries_project_page", {
      p_project: options.projectId,
      p_week_start: options.weekStart,
      p_limit: options.limit ?? 20,
      p_offset: options.offset ?? 0,
    });
    if (error) return { data: null, error };
    return { data: toObject(data) as RawProjectTime | null, error: null };
  });
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  return { ok: true, data: mapProjectTime(result.data) };
}

/** One added query for the Projects list: totals for all rows shown at once. */
export async function getProjectTimeTotals(
  supabase: SupabaseClient,
  tenantId: string,
  options: { projectIds: readonly string[]; weekStart: string; today?: string },
): Promise<Result<Record<string, ProjectTimeTotals>>> {
  const ids = [...new Set(options.projectIds)].filter((id) => z.uuid().safeParse(id).success);
  if (ids.length === 0) return { ok: true, data: {} };
  const result = await query<RawProjectTimeRow[]>(async () => {
    const { data, error } = await supabase
      .from("time_entries")
      .select("project_id, minutes, spent_on")
      .eq("tenant_id", tenantId)
      .in("project_id", ids)
      .not("minutes", "is", null);
    if (error) return { data: null, error };
    return { data: (data ?? []) as RawProjectTimeRow[], error: null };
  });
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  const rows = result.data.flatMap((row) => {
    const projectId = typeof row.project_id === "string" ? row.project_id : null;
    const spentOn = typeof row.spent_on === "string" ? row.spent_on : null;
    if (!projectId || !spentOn) return [];
    if (row.minutes === null || row.minutes === undefined) return [];
    const minutes = typeof row.minutes === "number" ? row.minutes : Number(row.minutes);
    if (!Number.isFinite(minutes)) return [];
    return [{ projectId, minutes, spentOn }];
  });
  return {
    ok: true,
    data: projectTimeTotalsByProject(rows, ids, options.weekStart, options.today),
  };
}

export async function findTaskForTime(
  supabase: SupabaseClient,
  tenantId: string,
  taskId: string,
): Promise<Result<TaskTimeContext | null>> {
  if (!z.uuid().safeParse(taskId).success) return { ok: true, data: null };
  const result = await query<RawTaskTimeRow | null>(() =>
    supabase
      .from("tasks")
      .select("id, title, project_id, contact_id, company_id, project:projects(contact_id, company_id)")
      .eq("tenant_id", tenantId)
      .eq("id", taskId)
      .maybeSingle<RawTaskTimeRow>(),
  );
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  const row = result.data;
  if (!row) return { ok: true, data: null };
  const project = Array.isArray(row.project) ? row.project[0] ?? null : row.project;
  return {
    ok: true,
    data: {
      id: row.id,
      title: row.title,
      projectId: row.project_id,
      contactId: row.contact_id ?? project?.contact_id ?? null,
      companyId: row.company_id ?? project?.company_id ?? null,
    },
  };
}

export async function contactInBusiness(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<boolean>> {
  if (!z.uuid().safeParse(contactId).success) return { ok: true, data: false };
  const result = await query<{ id: string } | null>(() =>
    supabase
      .from("contacts")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .maybeSingle<{ id: string }>(),
  );
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  return { ok: true, data: Boolean(result.data) };
}

export async function companyInBusiness(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
): Promise<Result<boolean>> {
  if (!z.uuid().safeParse(companyId).success) return { ok: true, data: false };
  const result = await query<{ id: string } | null>(() =>
    supabase
      .from("companies")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("id", companyId)
      .maybeSingle<{ id: string }>(),
  );
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  return { ok: true, data: Boolean(result.data) };
}

export async function findProjectForTime(
  supabase: SupabaseClient,
  tenantId: string,
  projectId: string,
): Promise<Result<ProjectTimeContext | null>> {
  if (!z.uuid().safeParse(projectId).success) return { ok: true, data: null };
  const result = await query<{ id: string; contact_id: string | null; company_id: string | null } | null>(() =>
    supabase
      .from("projects")
      .select("id, contact_id, company_id")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("id", projectId)
      .maybeSingle<{ id: string; contact_id: string | null; company_id: string | null }>(),
  );
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  const row = result.data;
  if (!row) return { ok: true, data: null };
  return {
    ok: true,
    data: { id: row.id, contactId: row.contact_id, companyId: row.company_id },
  };
}

export async function insertRunningTimer(
  supabase: SupabaseClient,
  tenantId: string,
  input: {
    userId: string;
    projectId: string | null;
    taskId: string | null;
    contactId: string | null;
    companyId: string | null;
    spentOn: string;
    startedAt: string;
  },
): Promise<Result<RunningTimer>> {
  const result = await query<{ id: string; task_id: string | null; started_at: string } | null>(
    async () => {
      const { data, error } = await supabase
        .from("time_entries")
        .insert({
          tenant_id: tenantId,
          project_id: input.projectId,
          task_id: input.taskId,
          contact_id: input.contactId,
          company_id: input.companyId,
          note: null,
          minutes: null,
          spent_on: input.spentOn,
          created_by: input.userId,
          started_at: input.startedAt,
        })
        .select("id, task_id, started_at")
        .single<{ id: string; task_id: string | null; started_at: string }>();
      return { data, error };
    },
  );
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  if (!result.data) return { ok: false, error: validationError(TIME_REFUSED.entry) };
  return {
    ok: true,
    data: {
      id: result.data.id,
      taskId: result.data.task_id,
      taskTitle: null,
      startedAt: result.data.started_at,
    },
  };
}

export async function stopTimer(
  supabase: SupabaseClient,
  tenantId: string,
  entryId: string,
  userId: string,
  now: Date = new Date(),
  timeZone = "UTC",
): Promise<Result<StopTimerResult>> {
  if (!z.uuid().safeParse(entryId).success) {
    return { ok: false, error: validationError(TIME_REFUSED.entry) };
  }
  const loaded = await query<{
    id: string;
    task_id: string | null;
    project_id: string | null;
    created_by: string | null;
    minutes: number | null;
    started_at: string | null;
  } | null>(() =>
    supabase
      .from("time_entries")
      .select("id, task_id, project_id, created_by, minutes, started_at")
      .eq("tenant_id", tenantId)
      .eq("id", entryId)
      .maybeSingle<{
        id: string;
        task_id: string | null;
        project_id: string | null;
        created_by: string | null;
        minutes: number | null;
        started_at: string | null;
      }>(),
  );
  if (!loaded.ok) return { ok: false, error: plainTimeError(loaded.error) };
  const entry = loaded.data;
  if (!entry) return { ok: false, error: validationError(TIME_REFUSED.entry) };
  if (entry.created_by !== userId) {
    return { ok: false, error: validationError(TIME_REFUSED.ownTimer) };
  }
  if (entry.minutes !== null || !entry.started_at) {
    return { ok: false, error: validationError(TIME_REFUSED.alreadyStopped) };
  }

  const minutes = elapsedMinutes(entry.started_at, now);
  const spentOn = dateInZone(now, timeZone);
  const updated = await query<Array<{ id: string }>>(() =>
    supabase
      .from("time_entries")
      .update({ minutes, spent_on: spentOn })
      .eq("tenant_id", tenantId)
      .eq("id", entryId)
      .eq("created_by", userId)
      .is("minutes", null)
      .select("id"),
  );
  if (!updated.ok) return { ok: false, error: plainTimeError(updated.error) };
  if (!updated.data[0]) return { ok: false, error: validationError(TIME_REFUSED.alreadyStopped) };
  return {
    ok: true,
    data: {
      id: entry.id,
      taskId: entry.task_id,
      projectId: entry.project_id,
      minutes,
      spentOn,
    },
  };
}

export async function createTimeEntry(
  supabase: SupabaseClient,
  tenantId: string,
  input: {
    userId: string;
    projectId: string | null;
    taskId: string | null;
    contactId: string | null;
    companyId: string | null;
    note: string | null;
    minutes: number;
    spentOn: string;
  },
): Promise<Result<{ id: string; projectId: string | null }>> {
  const result = await query<{ id: string } | null>(async () => {
    const { data, error } = await supabase
      .from("time_entries")
      .insert({
        tenant_id: tenantId,
        project_id: input.projectId,
        task_id: input.taskId,
        contact_id: input.contactId,
        company_id: input.companyId,
        note: input.note,
        minutes: input.minutes,
        spent_on: input.spentOn,
        created_by: input.userId,
        started_at: null,
      })
      .select("id")
      .single<{ id: string }>();
    return { data, error };
  });
  if (!result.ok) return { ok: false, error: plainTimeError(result.error) };
  if (!result.data) return { ok: false, error: validationError(TIME_REFUSED.entry) };
  return { ok: true, data: { id: result.data.id, projectId: input.projectId } };
}

export async function deleteTimeEntry(
  supabase: SupabaseClient,
  tenantId: string,
  entryId: string,
  actor: { userId: string; isOwner: boolean },
): Promise<Result<DeleteTimeEntryResult>> {
  if (!z.uuid().safeParse(entryId).success) {
    return { ok: false, error: validationError(TIME_REFUSED.entry) };
  }
  const loaded = await query<{
    id: string;
    tenant_id: string;
    project_id: string | null;
    task_id: string | null;
    created_by: string | null;
  } | null>(() =>
    supabase
      .from("time_entries")
      .select("id, tenant_id, project_id, task_id, created_by")
      .eq("tenant_id", tenantId)
      .eq("id", entryId)
      .maybeSingle<{
        id: string;
        tenant_id: string;
        project_id: string | null;
        task_id: string | null;
        created_by: string | null;
      }>(),
  );
  if (!loaded.ok) return { ok: false, error: plainTimeError(loaded.error) };
  const entry = loaded.data;
  if (!entry) return { ok: false, error: validationError(TIME_REFUSED.entry) };

  const refusal = deleteTimeEntryRefusal(
    { tenantId: entry.tenant_id, createdBy: entry.created_by },
    { tenantId, userId: actor.userId, isOwner: actor.isOwner },
  );
  if (refusal) return { ok: false, error: validationError(refusal) };

  const deleted = await query<Array<{ id: string }>>(() =>
    supabase
      .from("time_entries")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("id", entryId)
      .select("id"),
  );
  if (!deleted.ok) return { ok: false, error: plainTimeError(deleted.error) };
  if (!deleted.data[0]) return { ok: false, error: validationError(TIME_REFUSED.entry) };
  return {
    ok: true,
    data: { id: entry.id, taskId: entry.task_id, projectId: entry.project_id },
  };
}
