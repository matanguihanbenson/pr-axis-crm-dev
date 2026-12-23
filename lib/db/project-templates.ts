import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  PROJECT_TEMPLATE_COPY,
  buildProjectTemplateTasks,
  type ProjectTemplateId,
} from "@/lib/project-templates";
import { query, type Result } from "./result";
import { createProject, getProject, type ProjectInput } from "./projects";
import { createTasks } from "./tasks";

export type ProjectTemplateCreateOutcome = {
  id: string;
  tasksAdded: number;
  /** The project exists, but its template tasks did not land. */
  tasksError: AppError | null;
};

/**
 * Create the project, then insert all its template tasks in one batch. A task
 * failure keeps the new project and returns the error so the form can say so
 * and offer the retry action; the project itself is never rolled back here.
 */
export async function createProjectWithTemplate(
  supabase: SupabaseClient,
  tenantId: string,
  input: ProjectInput,
  templateId: ProjectTemplateId,
  today: string,
): Promise<Result<ProjectTemplateCreateOutcome>> {
  const created = await createProject(supabase, tenantId, input);
  if (!created.ok) return created;
  const projectId = created.data.id;
  const tasks = buildProjectTemplateTasks(templateId, input.startDate ?? today);
  if (tasks.length === 0) {
    return { ok: true, data: { id: projectId, tasksAdded: 0, tasksError: null } };
  }
  const inserted = await createTasks(
    supabase,
    tenantId,
    tasks.map((task) => ({
      title: task.title,
      dueDate: task.dueDate,
      projectId,
    })),
  );
  if (!inserted.ok) {
    return {
      ok: true,
      data: { id: projectId, tasksAdded: 0, tasksError: inserted.error },
    };
  }
  return {
    ok: true,
    data: { id: projectId, tasksAdded: inserted.data.length, tasksError: null },
  };
}

/**
 * Add one template's tasks to an existing project. The project must belong to
 * this tenant and must still have no tasks, open or done.
 */
export async function addTemplateToProject(
  supabase: SupabaseClient,
  tenantId: string,
  projectId: string,
  templateId: Exclude<ProjectTemplateId, "none">,
  today: string,
): Promise<Result<{ id: string; tasksAdded: number }>> {
  const project = await getProject(supabase, tenantId, projectId);
  if (!project.ok) return project;
  if (!project.data) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        message: PROJECT_TEMPLATE_COPY.notFound,
        detail: { tenantId, projectId, stage: "project_template" },
      }),
    };
  }

  const existing = await query<Array<{ id: string }>>(() =>
    supabase
      .from("tasks")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("project_id", projectId)
      .limit(1),
  );
  if (!existing.ok) return existing;
  if (existing.data.length > 0) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        message: PROJECT_TEMPLATE_COPY.alreadyHasTasks,
        detail: { tenantId, projectId, stage: "project_template" },
      }),
    };
  }

  const tasks = buildProjectTemplateTasks(templateId, project.data.startDate ?? today);
  const inserted = await createTasks(
    supabase,
    tenantId,
    tasks.map((task) => ({
      title: task.title,
      dueDate: task.dueDate,
      projectId,
    })),
  );
  if (!inserted.ok) return inserted;
  return { ok: true, data: { id: projectId, tasksAdded: inserted.data.length } };
}
