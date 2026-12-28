"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { listCompanyChoices } from "@/lib/db/companies";
import { listContactChoices } from "@/lib/db/contacts";
import {
  addTemplateToProject,
  createProjectWithTemplate,
} from "@/lib/db/project-templates";
import {
  createProject,
  getProjectForQuote,
  saveProjectNotes,
  setProjectStage,
  updateProject,
  type ProjectInput,
} from "@/lib/db/projects";
import { getQuote } from "@/lib/db/quotes";
import { PROJECT_FROM_QUOTE } from "@/lib/projects";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import {
  PROJECT_STAGES,
  type ProjectStage,
} from "@/lib/projects";
import {
  PROJECT_TEMPLATE_COPY,
  PROJECT_TEMPLATE_IDS,
  getProjectTemplate,
  type ProjectTemplateId,
} from "@/lib/project-templates";
import { getServerSupabase } from "@/lib/supabase/server";

const NOT_SAVED =
  "The project was not saved. Reload the page and try again. If it keeps happening, contact pr-axis.";

const NOT_CHANGED =
  "The project was not changed. Reload the page and try again. If it keeps happening, contact pr-axis.";

const PROJECT_NOT_FOUND = "That project is not in this business.";

export type ProjectActionResult = {
  error: string | null;
  id?: string;
  tasksAdded?: number;
  tasksFailed?: boolean;
  template?: ProjectTemplateId;
};
export type ProjectStageActionResult = { error: string | null; stage?: ProjectStage };
export type ProjectTemplateActionResult = { error: string | null; added?: number };

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  await requireFeatureEnabled(session.data.tenant.id, "core_crm", "projects");
  if (!isClientRole(session.data.role) || !can(session.data.role, "contacts.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot write projects" } });
  }
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

async function caught(cause: unknown, fallback: string, tenantId?: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { tenantId, module: "projects" });
  return cause.code === "CRM_UNAUTHORIZED" || cause.code === "CRM_VALIDATION_FAILED"
    ? userMessage(cause.code, fallback)
    : fallback;
}

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const projectSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    companyId: z.uuid().nullable().default(null),
    contactId: z.uuid().nullable().default(null),
    valueCents: z.number().int().min(0).max(100_000_000_000).nullable().default(null),
    startDate: dateSchema.nullable().default(null),
    dueDate: dateSchema.nullable().default(null),
    stage: z.enum(PROJECT_STAGES),
    notes: z.string().trim().max(4000).nullable().default(null),
    estimatedMinutes: z.number().int().min(1).max(1_000_000).nullable().default(null),
    template: z.enum(PROJECT_TEMPLATE_IDS).default("none"),
  })
  .refine((data) => !data.startDate || !data.dueDate || data.dueDate >= data.startDate, {
    path: ["dueDate"],
  });

function toInput(data: z.infer<typeof projectSchema>): ProjectInput {
  return {
    name: data.name,
    companyId: data.companyId,
    contactId: data.contactId,
    valueCents: data.valueCents,
    startDate: data.startDate,
    dueDate: data.dueDate,
    stage: data.stage,
    notes: data.notes?.trim() ? data.notes.trim() : null,
    estimatedMinutes: data.estimatedMinutes,
  };
}

export async function createProjectAction(input: unknown): Promise<ProjectActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    const parsed = projectSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "projects" },
        ),
      };
    }

    const templateId = parsed.data.template;
    if (templateId !== "none") {
      await requireFeatureEnabled(tenantId, "core_crm", "tasks");
    }
    const today = dateInZone(new Date(), session.tenant.timezone ?? "UTC");

    const guarded = await guardAction(
      {
        scope: "project",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 8 * 1024,
        payload: parsed.data,
        timeoutMs: 20_000,
      },
      () =>
        createProjectWithTemplate(
          supabase,
          tenantId!,
          toInput(parsed.data),
          templateId,
          today,
        ),
    );
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_SAVED, tenantId) };
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };

    revalidatePath("/projects");
    revalidatePath(`/projects/${result.data.id}`);
    if (result.data.tasksError) {
      await failAction(
        result.data.tasksError,
        { tenantId, module: "projects" },
        PROJECT_TEMPLATE_COPY.partial,
      );
      return {
        error: null,
        id: result.data.id,
        tasksAdded: 0,
        tasksFailed: true,
        template: templateId,
      };
    }
    return {
      error: null,
      id: result.data.id,
      tasksAdded: result.data.tasksAdded,
      tasksFailed: false,
      template: templateId,
    };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

/** One press starts a project from an accepted quote, with its person and value. */
export async function startProjectFromQuoteAction(
  quoteId: string,
  name: string,
): Promise<ProjectActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(quoteId).success) return { error: PROJECT_FROM_QUOTE.notFound };
    const parsedName = z.string().trim().min(1).max(200).safeParse(name);
    if (!parsedName.success) return { error: PROJECT_FROM_QUOTE.noName };

    const timeZone = session.tenant.timezone ?? "Asia/Manila";
    const today = dateInZone(new Date(), timeZone);
    const quote = await getQuote(supabase, tenantId, quoteId, today);
    if (!quote.ok) return { error: await caught(quote.error, PROJECT_FROM_QUOTE.failed, tenantId) };
    if (!quote.data) return { error: PROJECT_FROM_QUOTE.notFound };
    if (quote.data.status !== "accepted") return { error: PROJECT_FROM_QUOTE.notAccepted };

    const existing = await getProjectForQuote(supabase, tenantId, quoteId);
    if (!existing.ok) {
      return { error: await caught(existing.error, PROJECT_FROM_QUOTE.failed, tenantId) };
    }
    if (existing.data) return { error: PROJECT_FROM_QUOTE.existing, id: existing.data.id };

    const created = await createProject(supabase, tenantId, {
      name: parsedName.data,
      companyId: null,
      contactId: quote.data.contactId,
      quoteId,
      valueCents: quote.data.totalCents > 0 ? quote.data.totalCents : null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    if (!created.ok) return { error: await caught(created.error, PROJECT_FROM_QUOTE.failed, tenantId) };

    revalidatePath("/quotes");
    revalidatePath(`/quotes/${quoteId}`);
    revalidatePath("/projects");
    revalidatePath(`/projects/${created.data.id}`);
    return { error: null, id: created.data.id };
  } catch (cause) {
    return { error: await caught(cause, PROJECT_FROM_QUOTE.failed, tenantId) };
  }
}

export async function updateProjectAction(
  projectId: string,
  input: unknown,
): Promise<ProjectActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(projectId).success) return { error: PROJECT_NOT_FOUND };

    const parsed = projectSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "projects" },
        ),
      };
    }

    const guarded = await guardAction(
      {
        scope: "project",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 8 * 1024,
        payload: parsed.data,
        timeoutMs: 15_000,
      },
      () => updateProject(supabase, tenantId!, projectId, toInput(parsed.data)),
    );
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_SAVED, tenantId) };
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };
    if (!result.data.saved) return { error: PROJECT_NOT_FOUND };

    revalidatePath("/projects");
    revalidatePath(`/projects/${projectId}`);
    return { error: null, id: projectId };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function saveProjectNotesAction(
  projectId: string,
  notes: string,
): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(projectId).success) return { error: PROJECT_NOT_FOUND };
    const parsed = z.string().max(4000).safeParse(notes);
    if (!parsed.success) return { error: NOT_SAVED };
    const clean = parsed.data.trim() ? parsed.data.trim() : null;

    const guarded = await guardAction(
      {
        scope: "project",
        key: session.userId,
        limit: 60,
        windowMs: 60_000,
        maxBytes: 8 * 1024,
        payload: { projectId, notes: clean },
        timeoutMs: 15_000,
      },
      () => saveProjectNotes(supabase, tenantId!, projectId, clean),
    );
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_SAVED, tenantId) };
    const result = guarded.value;
    if (!result.ok) return { error: await caught(result.error, NOT_SAVED, tenantId) };
    if (!result.data.saved) return { error: PROJECT_NOT_FOUND };

    revalidatePath("/projects");
    revalidatePath(`/projects/${projectId}`);
    return { error: null };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function updateProjectStageAction(
  projectId: string,
  stage: ProjectStage,
): Promise<ProjectStageActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    if (!z.uuid().safeParse(projectId).success) return { error: PROJECT_NOT_FOUND };
    const parsedStage = z.enum(PROJECT_STAGES).safeParse(stage);
    if (!parsedStage.success) return { error: NOT_CHANGED };

    const result = await setProjectStage(supabase, tenantId, projectId, parsedStage.data);
    if (!result.ok) return { error: await caught(result.error, NOT_CHANGED, tenantId) };

    revalidatePath("/projects");
    revalidatePath(`/projects/${projectId}`);
    return { error: null, stage: result.data.stage };
  } catch (cause) {
    return { error: await caught(cause, NOT_CHANGED, tenantId) };
  }
}

export async function applyProjectTemplateAction(
  projectId: string,
  templateId: ProjectTemplateId,
): Promise<ProjectTemplateActionResult> {
  let tenantId: string | undefined;
  try {
    const { session, supabase } = await context();
    tenantId = session.tenant.id;
    await requireFeatureEnabled(tenantId, "core_crm", "tasks");
    if (!z.uuid().safeParse(projectId).success) return { error: PROJECT_NOT_FOUND };
    const parsed = z.enum(PROJECT_TEMPLATE_IDS).safeParse(templateId);
    const template = parsed.success ? getProjectTemplate(parsed.data) : null;
    if (!template) return { error: PROJECT_TEMPLATE_COPY.chooseTemplate };
    const today = dateInZone(new Date(), session.tenant.timezone ?? "UTC");

    const guarded = await guardAction(
      {
        scope: "project",
        key: session.userId,
        limit: 30,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: { projectId, templateId: template.id },
        timeoutMs: 20_000,
      },
      () => addTemplateToProject(supabase, tenantId!, projectId, template.id, today),
    );
    if (!guarded.ok) return { error: await caught(new AppError("CRM_RATE_LIMITED"), NOT_SAVED, tenantId) };
    const result = guarded.value;
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "projects" });
      return {
        error:
          result.error.code === "CRM_VALIDATION_FAILED"
            ? result.error.message
            : NOT_SAVED,
      };
    }

    revalidatePath("/projects");
    revalidatePath(`/projects/${projectId}`);
    return { error: null, added: result.data.tasksAdded };
  } catch (cause) {
    return { error: await caught(cause, NOT_SAVED, tenantId) };
  }
}

export async function searchProjectCompanies(
  input: string,
): Promise<{ options?: Array<{ id: string; label: string }>; error?: string }> {
  try {
    const search = z.string().trim().max(120).parse(input);
    const { session, supabase } = await context();
    const result = await listCompanyChoices(supabase, session.tenant.id, search);
    if (!result.ok) return { error: "Companies could not load. Try again." };
    return { options: result.data.slice(0, 20).map((row) => ({ id: row.id, label: row.name })) };
  } catch {
    return { error: "Companies could not load. Try again." };
  }
}

export async function searchProjectContacts(
  input: string,
): Promise<{ options?: Array<{ id: string; label: string; description?: string }>; error?: string }> {
  try {
    const search = z.string().trim().max(120).parse(input);
    const { session, supabase } = await context();
    const result = await listContactChoices(supabase, session.tenant.id, search);
    if (!result.ok) return { error: "People could not load. Try again." };
    return {
      options: result.data.slice(0, 20).map((row) => ({
        id: row.id,
        label: row.name,
        description: row.company?.name,
      })),
    };
  } catch {
    return { error: "People could not load. Try again." };
  }
}
