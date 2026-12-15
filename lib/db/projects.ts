import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { query, type Result } from "./result";
import {
  PROJECT_STAGES,
  isProjectStage,
  type ProjectChoice,
  type ProjectStage,
} from "@/lib/projects";

export const PROJECT_PAGE_SIZE = 50;

const PROJECT_SELECT =
  "id, name, company_id, contact_id, value_cents, start_date, due_date, stage, notes, updated_at, company:companies(id, name), contact:contacts(id, name)";

type Relation = { id: string; name: string } | Relation[] | null;

type RawProject = {
  id: string;
  name: string;
  company_id: string | null;
  contact_id: string | null;
  value_cents: number | string | null;
  start_date: string | null;
  due_date: string | null;
  stage: string;
  notes: string | null;
  updated_at: string;
  company: Relation;
  contact: Relation;
};

export type Project = {
  id: string;
  name: string;
  companyId: string | null;
  companyName: string | null;
  contactId: string | null;
  contactName: string | null;
  valueCents: number | null;
  startDate: string | null;
  dueDate: string | null;
  stage: ProjectStage;
  notes: string | null;
  updatedAt: string;
};

export type ProjectInput = {
  name: string;
  companyId: string | null;
  contactId: string | null;
  valueCents: number | null;
  startDate: string | null;
  dueDate: string | null;
  stage: ProjectStage;
  notes: string | null;
};

export type ProjectCounts = Record<ProjectStage, number>;

function firstRelation(value: Relation): { id: string; name: string } | null {
  if (!value) return null;
  if (Array.isArray(value)) return (value[0] ?? null) as { id: string; name: string } | null;
  return value;
}

function toProject(row: RawProject): Project {
  const company = firstRelation(row.company);
  const contact = firstRelation(row.contact);
  const value = row.value_cents == null ? null : Number(row.value_cents);
  return {
    id: row.id,
    name: row.name,
    companyId: company?.id ?? row.company_id,
    companyName: company?.name ?? null,
    contactId: contact?.id ?? row.contact_id,
    contactName: contact?.name ?? null,
    valueCents: value != null && Number.isFinite(value) ? value : null,
    startDate: row.start_date,
    dueDate: row.due_date,
    stage: isProjectStage(row.stage) ? row.stage : "plan",
    notes: row.notes,
    updatedAt: row.updated_at,
  };
}

function projectRow(input: ProjectInput) {
  return {
    name: input.name,
    company_id: input.companyId,
    contact_id: input.contactId,
    value_cents: input.valueCents,
    start_date: input.startDate,
    due_date: input.dueDate,
    stage: input.stage,
    notes: input.notes,
  };
}

export async function createProject(
  supabase: SupabaseClient,
  tenantId: string,
  input: ProjectInput,
): Promise<Result<{ id: string }>> {
  return query(async () => {
    const { data, error } = await supabase
      .from("projects")
      .insert({ tenant_id: tenantId, ...projectRow(input) })
      .select("id")
      .single();
    if (error) return { data: null, error };
    return { data: data as { id: string }, error: null };
  });
}

export async function updateProject(
  supabase: SupabaseClient,
  tenantId: string,
  projectId: string,
  input: ProjectInput,
): Promise<Result<{ saved: boolean }>> {
  return query(async () => {
    const { data, error } = await supabase
      .from("projects")
      .update(projectRow(input))
      .eq("id", projectId)
      .eq("tenant_id", tenantId)
      .select("id")
      .maybeSingle();
    if (error) return { data: null, error };
    return { data: { saved: Boolean(data) }, error: null };
  });
}

export async function setProjectStage(
  supabase: SupabaseClient,
  tenantId: string,
  projectId: string,
  stage: ProjectStage,
): Promise<Result<{ stage: ProjectStage }>> {
  return query(async () => {
    const { data, error } = await supabase
      .from("projects")
      .update({ stage })
      .eq("id", projectId)
      .eq("tenant_id", tenantId)
      .select("stage")
      .maybeSingle();
    if (error) return { data: null, error };
    if (!data) return { data: null, error: { message: "Project not found" } };
    return { data: { stage }, error: null };
  });
}

export async function getProject(
  supabase: SupabaseClient,
  tenantId: string,
  projectId: string,
): Promise<Result<Project | null>> {
  if (!z.uuid().safeParse(projectId).success) return { ok: true, data: null };
  const result = await query<RawProject | null>(async () => {
    const { data, error } = await supabase
      .from("projects")
      .select(PROJECT_SELECT)
      .eq("id", projectId)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (error) return { data: null, error };
    return { data: data as RawProject | null, error: null };
  });
  if (!result.ok) return result;
  return { ok: true, data: result.data ? toProject(result.data) : null };
}

export async function listProjectsPage(
  supabase: SupabaseClient,
  tenantId: string,
  options: { stage?: ProjectStage | null; page?: number } = {},
): Promise<Result<{ rows: Project[]; total: number; counts: ProjectCounts; page: number; pageCount: number }>> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  return query(async () => {
    const countResults = await Promise.all(
      PROJECT_STAGES.map(async (stage) => {
        const { count, error } = await supabase
          .from("projects")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .eq("stage", stage);
        return { stage, count: count ?? 0, error };
      }),
    );
    const failed = countResults.find((row) => row.error);
    if (failed?.error) return { data: null, error: failed.error };

    const counts = Object.fromEntries(
      countResults.map((row) => [row.stage, row.count]),
    ) as ProjectCounts;

    let request = supabase
      .from("projects")
      .select(PROJECT_SELECT, { count: "exact" })
      .eq("tenant_id", tenantId);
    if (options.stage) request = request.eq("stage", options.stage);
    const from = (page - 1) * PROJECT_PAGE_SIZE;
    const { data, error, count } = await request
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PROJECT_PAGE_SIZE - 1);
    if (error) return { data: null, error };

    const total = count ?? 0;
    const rows = ((data ?? []) as RawProject[]).map(toProject);
    return {
      data: {
        rows,
        total,
        counts,
        page,
        pageCount: Math.max(1, Math.ceil(total / PROJECT_PAGE_SIZE)),
      },
      error: null,
    };
  });
}

async function listProjectsBy(
  supabase: SupabaseClient,
  tenantId: string,
  column: "company_id" | "contact_id",
  id: string,
  limit = PROJECT_PAGE_SIZE,
): Promise<Result<Project[]>> {
  if (!z.uuid().safeParse(id).success) return { ok: true, data: [] };
  const result = await query<RawProject[]>(async () => {
    const { data, error } = await supabase
      .from("projects")
      .select(PROJECT_SELECT)
      .eq("tenant_id", tenantId)
      .eq(column, id)
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return { data: null, error };
    return { data: (data ?? []) as RawProject[], error: null };
  });
  if (!result.ok) return result;
  return { ok: true, data: result.data.map(toProject) };
}

export function listProjectsForCompany(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
): Promise<Result<Project[]>> {
  return listProjectsBy(supabase, tenantId, "company_id", companyId);
}

export function listProjectsForContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<Project[]>> {
  return listProjectsBy(supabase, tenantId, "contact_id", contactId);
}

/** Each live contact's company, for the won-deal Start a project prefill. */
export async function listContactCompanies(
  supabase: SupabaseClient,
  tenantId: string,
  contactIds: readonly string[],
): Promise<Result<Record<string, ProjectChoice>>> {
  const ids = [...new Set(contactIds)].filter((id) => z.uuid().safeParse(id).success);
  if (ids.length === 0) return { ok: true, data: {} };
  const result = await query<
    Array<{ id: string; company: { id: string; name: string } | Array<{ id: string; name: string }> | null }>
  >(async () => {
    const { data, error } = await supabase
      .from("contacts")
      .select("id, company:companies(id, name)")
      .eq("tenant_id", tenantId)
      .in("id", ids);
    if (error) return { data: null, error };
    return {
      data: (data ?? []) as Array<{
        id: string;
        company: { id: string; name: string } | Array<{ id: string; name: string }> | null;
      }>,
      error: null,
    };
  });
  if (!result.ok) return result;
  const map: Record<string, ProjectChoice> = {};
  for (const row of result.data) {
    const company = Array.isArray(row.company) ? row.company[0] : row.company;
    if (company) map[row.id] = { id: company.id, label: company.name };
  }
  return { ok: true, data: map };
}
