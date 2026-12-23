import type { SupabaseClient } from "@supabase/supabase-js";
import { dayMonth } from "@/components/client/pipeline/deal-labels";
import { AppError } from "@/lib/errors";
import { query, queryPage, type Result } from "./result";

const DAY_MS = 24 * 60 * 60 * 1000;

export type TaskGroupKey = "overdue" | "today" | "week" | "later" | "done";

export type Task = {
  id: string;
  tenant_id: string;
  title: string;
  note: string | null;
  due_date: string;
  owner: string | null;
  status: "open" | "done";
  done_at: string | null;
  contact_id: string | null;
  company_id: string | null;
  opportunity_id: string | null;
  project_id: string | null;
  created_at: string;
  updated_at: string;
};

export type TaskListItem = Task & {
  contact: { id: string; name: string } | null;
  company: { id: string; name: string } | null;
  opportunity: { id: string; title: string } | null;
  project: { id: string; name: string } | null;
};

export type TaskHistoryEvent = {
  id: number;
  tenant_id: string;
  task_id: string;
  kind: "created" | "assigned" | "edited" | "completed" | "reopened";
  occurred_at: string;
  actor_id: string | null;
  actor_label: string;
  previous_owner_label: string | null;
  owner_label: string | null;
  changes: Record<string, unknown>;
  task?: { id: string; title: string; contact_id?: string | null } | null;
};

export type TaskTarget = {
  kind: "deal" | "person" | "company" | "project";
  id: string;
  label: string;
  href: string;
};

export const TASK_GROUPS: Array<{ key: TaskGroupKey; label: string }> = [
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "later", label: "Later" },
  { key: "done", label: "Done" },
];

export const TASK_EMPTY = {
  overdue: "No overdue tasks.",
  today: "No tasks due today.",
  week: "Nothing due this week.",
  later: "No tasks later.",
  done: "No done tasks.",
} as const;

/** The last day that still counts as "later this week". */
export const WEEK_AHEAD_DAYS = 6;

const TASK_SELECT = "*, contact:contacts(id,name), company:companies(id,name), opportunity:opportunities(id,title), project:projects(id,name)";

export const TASK_TARGET_KINDS = {
  deal: "Deal",
  person: "Person",
  company: "Company",
  project: "Project",
} as const;

function daysBetween(today: string, date: string): number {
  const at = (value: string) =>
    Date.UTC(
      Number(value.slice(0, 4)),
      Number(value.slice(5, 7)) - 1,
      Number(value.slice(8, 10)),
    );
  return Math.round((at(date) - at(today)) / DAY_MS);
}

/**
 * The one link a row shows. A task may carry all three, and the deal wins,
 * because it is the most specific place the work sits.
 */
export function taskTarget(task: TaskListItem | null | undefined): TaskTarget | null {
  if (!task) return null;
  if (task.opportunity) {
    return {
      kind: "deal",
      id: task.opportunity.id,
      label: task.opportunity.title,
      href: `/pipeline/${task.opportunity.id}`,
    };
  }
  if (task.contact) {
    return {
      kind: "person",
      id: task.contact.id,
      label: task.contact.name,
      href: `/contacts/${task.contact.id}`,
    };
  }
  if (task.company) {
    return {
      kind: "company",
      id: task.company.id,
      label: task.company.name,
      href: `/companies/${task.company.id}`,
    };
  }
  if (task.project) {
    return {
      kind: "project",
      id: task.project.id,
      label: task.project.name,
      href: `/projects/${task.project.id}`,
    };
  }
  return null;
}

export function taskGroup(task: Pick<Task, "due_date" | "status">, today: string): TaskGroupKey {
  if (task.status === "done") return "done";
  const days = daysBetween(today, task.due_date);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= WEEK_AHEAD_DAYS) return "week";
  return "later";
}

/** "3 days late", "Due today", "Tomorrow", "Due 20 Dec". */
export function taskDueWords(task: Pick<Task, "due_date">, today: string): string {
  const days = daysBetween(today, task.due_date);
  if (days === 0) return "Due today";
  if (days === 1) return "Tomorrow";
  if (days < 0) {
    const late = Math.abs(days);
    return late === 1 ? "1 day late" : `${late} days late`;
  }
  return `Due ${dayMonth(task.due_date)}`;
}

export function groupTasks(
  tasks: TaskListItem[],
  today: string,
): Record<TaskGroupKey, TaskListItem[]> {
  const groups: Record<TaskGroupKey, TaskListItem[]> = {
    overdue: [],
    today: [],
    week: [],
    later: [],
    done: [],
  };
  for (const task of tasks) groups[taskGroup(task, today)].push(task);
  return groups;
}

export const TASK_PAGE_SIZE = 50;

export async function getTask(
  supabase: SupabaseClient,
  tenantId: string,
  taskId: string,
): Promise<Result<TaskListItem | null>> {
  return query(() =>
    supabase
      .from("tasks")
      .select(TASK_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", taskId)
      .maybeSingle<TaskListItem>(),
  );
}

export async function listTaskHistory(
  supabase: SupabaseClient,
  tenantId: string,
  { taskId, personId, page = 1 }: { taskId?: string; personId?: string; page?: number } = {},
): Promise<Result<{ rows: TaskHistoryEvent[]; total: number }>> {
  return queryPage(() => {
    const from = (page - 1) * TASK_PAGE_SIZE;
    let request = supabase
      .from("task_history")
      .select("*, task:tasks!inner(id,title,contact_id)", { count: "exact" })
      .eq("tenant_id", tenantId);
    if (taskId) request = request.eq("task_id", taskId);
    if (personId) request = request.eq("task.contact_id", personId);
    return request
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + TASK_PAGE_SIZE - 1)
      .returns<TaskHistoryEvent[]>();
  });
}

export async function listTasks(
  supabase: SupabaseClient,
  tenantId: string,
  {
    personId,
    projectId,
    history = false,
    page = 1,
    ownerId,
    dueOnOrBefore,
  }: {
    personId?: string;
    projectId?: string;
    history?: boolean;
    page?: number;
    ownerId?: string;
    dueOnOrBefore?: string;
  } = {},
): Promise<Result<{ rows: TaskListItem[]; total: number }>> {
  return queryPage(() => {
    const from = (page - 1) * TASK_PAGE_SIZE;
    let request = supabase
      .from("tasks")
      .select(TASK_SELECT, { count: "exact" })
      .eq("tenant_id", tenantId)
      .eq("status", history ? "done" : "open");
    if (personId) request = request.eq("contact_id", personId);
    if (projectId) request = request.eq("project_id", projectId);
    if (ownerId) request = request.eq("owner", ownerId);
    if (dueOnOrBefore) request = request.lte("due_date", dueOnOrBefore);
    request = history
      ? request.order("done_at", { ascending: false, nullsFirst: false })
      : request.order("due_date").order("created_at");
    return request
      .order("id")
      .range(from, from + TASK_PAGE_SIZE - 1)
      .returns<TaskListItem[]>();
  });
}

/** Moves the due day forward. A done or foreign task updates nothing. */
export async function snoozeTask(
  supabase: SupabaseClient,
  tenantId: string,
  taskId: string,
  dueDate: string,
): Promise<Result<{ id: string }>> {
  const result = await query<Array<{ id: string }>>(() =>
    supabase
      .from("tasks")
      .update({ due_date: dueDate })
      .eq("tenant_id", tenantId)
      .eq("id", taskId)
      .eq("status", "open")
      .select("id"),
  );
  if (!result.ok) return { ok: false, error: result.error };
  const row = result.data[0];
  if (!row) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: { reason: "This task changed or is unavailable. Refresh the page and try again." },
        message: "This task changed or is unavailable. Refresh the page and try again.",
      }),
    };
  }
  return { ok: true, data: row };
}

export type NewTask = {
  title: string;
  dueDate: string;
  note?: string | null;
  owner?: string | null;
  contactId?: string | null;
  companyId?: string | null;
  opportunityId?: string | null;
  projectId?: string | null;
};

export type TaskChanges = NewTask;

/** The trigger refuses a link or an owner from another business in plain words. */
function plainTaskReason(error: AppError): AppError {
  const thrown = typeof error.detail.thrown === "string" ? error.detail.thrown : "";
  const marker = "CRM_VALIDATION_FAILED: ";
  const at = thrown.indexOf(marker);
  if (at >= 0) {
    return new AppError("CRM_VALIDATION_FAILED", {
      detail: error.detail,
      message: thrown.slice(at + marker.length).trim(),
    });
  }
  return error;
}

export async function createTasks(
  supabase: SupabaseClient,
  tenantId: string,
  inputs: readonly NewTask[],
): Promise<Result<Task[]>> {
  if (inputs.length === 0) return { ok: true, data: [] };
  const result = await query<Task[]>(
    () =>
      supabase
        .from("tasks")
        .insert(
          inputs.map((input) => ({
            tenant_id: tenantId,
            title: input.title,
            note: input.note ?? null,
            due_date: input.dueDate,
            owner: input.owner ?? null,
            contact_id: input.contactId ?? null,
            company_id: input.companyId ?? null,
            opportunity_id: input.opportunityId ?? null,
            project_id: input.projectId ?? null,
          })),
        )
        .select("*"),
    "CRM_VALIDATION_FAILED",
  );
  if (!result.ok) return { ok: false, error: plainTaskReason(result.error) };
  return { ok: true, data: result.data ?? [] };
}

export async function createTask(
  supabase: SupabaseClient,
  tenantId: string,
  input: NewTask,
): Promise<Result<Task>> {
  const result = await createTasks(supabase, tenantId, [input]);
  if (!result.ok) return result;
  const task = result.data[0];
  if (!task) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: { reason: "The task was not saved." },
        message: "The task was not saved. Reload the page and try again.",
      }),
    };
  }
  return { ok: true, data: task };
}

export async function editTask(
  supabase: SupabaseClient,
  tenantId: string,
  taskId: string,
  version: string,
  input: TaskChanges,
): Promise<Result<Task>> {
  const result = await query<Task | null>(
    () =>
      supabase
        .from("tasks")
        .update({
          title: input.title,
          due_date: input.dueDate,
          note: input.note ?? null,
          owner: input.owner ?? null,
          contact_id: input.contactId ?? null,
          company_id: input.companyId ?? null,
          opportunity_id: input.opportunityId ?? null,
          project_id: input.projectId ?? null,
        })
        .eq("tenant_id", tenantId)
        .eq("id", taskId)
        .eq("updated_at", version)
        .select("*")
        .maybeSingle<Task>(),
    "CRM_VALIDATION_FAILED",
  );
  if (!result.ok) return { ok: false, error: plainTaskReason(result.error) };
  if (!result.data) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: { reason: "The task changed or is unavailable." },
        message: "This task changed or is unavailable. Refresh it before saving again.",
      }),
    };
  }
  return { ok: true, data: result.data };
}

/**
 * The tick. A row that belongs to another business updates nothing, so the
 * caller gets a refusal instead of a silent success.
 */
export async function setTaskDone(
  supabase: SupabaseClient,
  tenantId: string,
  taskId: string,
  done: boolean,
): Promise<Result<{ id: string; title: string }>> {
  const result = await query<Array<{ id: string; title: string }>>(() =>
    supabase
      .from("tasks")
      .update(
        done
          ? { status: "done", done_at: new Date().toISOString() }
          : { status: "open", done_at: null },
      )
      .eq("tenant_id", tenantId)
      .eq("id", taskId)
      .eq("status", done ? "open" : "done")
      .select("id, title"),
  );
  if (!result.ok) return { ok: false, error: result.error };
  const row = result.data[0];
  if (!row) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: { reason: "This task changed or is unavailable. Refresh Tasks and try again." },
        message: "This task changed or is unavailable. Refresh Tasks and try again.",
      }),
    };
  }
  return { ok: true, data: row };
}
