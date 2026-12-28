import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { query, type Result } from "./result";
import {
  PROJECT_STAGES,
  isProjectStage,
  jobProfit,
  projectMoneyTotals,
  type JobProfit,
  type ProjectChoice,
  type ProjectEventKind,
  type ProjectMoney,
  type ProjectStage,
  type ProjectVisit,
} from "@/lib/projects";
import { projectStripMonths, type ProjectStripFilter } from "@/lib/project-list";
import { escapeLikePattern } from "@/lib/utils/postgrest";
import { QUOTE_STATUS, quoteTotalCents, type QuoteStatus } from "@/lib/quotes-words";
import { getContactVisits, visitStatusWords } from "./contact-visits";
import { listExpenses } from "./expenses";
import { readInvoices } from "./timeline-shared";

export const PROJECT_PAGE_SIZE = 50;

const PROJECT_SELECT =
  "id, name, company_id, contact_id, quote_id, value_cents, start_date, due_date, stage, notes, estimated_minutes, updated_at, company:companies(id, name), contact:contacts(id, name)";

type Relation = { id: string; name: string } | Relation[] | null;

type RawProject = {
  id: string;
  name: string;
  company_id: string | null;
  contact_id: string | null;
  quote_id: string | null;
  value_cents: number | string | null;
  start_date: string | null;
  due_date: string | null;
  stage: string;
  notes: string | null;
  estimated_minutes: number | string | null;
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
  quoteId: string | null;
  valueCents: number | null;
  startDate: string | null;
  dueDate: string | null;
  stage: ProjectStage;
  notes: string | null;
  estimatedMinutes: number | null;
  updatedAt: string;
};

export type ProjectInput = {
  name: string;
  companyId: string | null;
  contactId: string | null;
  quoteId?: string | null;
  valueCents: number | null;
  startDate: string | null;
  dueDate: string | null;
  stage: ProjectStage;
  notes: string | null;
  estimatedMinutes?: number | null;
};

export type ProjectCounts = Record<ProjectStage, number>;

export type ProjectEvent = {
  id: number;
  kind: ProjectEventKind;
  fromStage: ProjectStage | null;
  toStage: ProjectStage | null;
  actorId: string | null;
  actorLabel: string;
  createdAt: string;
};

export type ProjectQuote = {
  id: string;
  number: string;
  title: string;
  statusWords: string;
  totalCents: number;
  validUntil: string | null;
};

type RawProjectEvent = {
  id: number;
  kind: string;
  from_stage: string | null;
  to_stage: string | null;
  actor_id: string | null;
  actor_label: string;
  created_at: string;
};

type RawQuoteLine = { quantity: number | string; unit_price_cents: number };

type RawProjectQuote = {
  id: string;
  number: string;
  title: string;
  status: string;
  valid_until: string | null;
  lines: RawQuoteLine[] | null;
};

function firstRelation(value: Relation): { id: string; name: string } | null {
  if (!value) return null;
  if (Array.isArray(value)) return (value[0] ?? null) as { id: string; name: string } | null;
  return value;
}

function toProject(row: RawProject): Project {
  const company = firstRelation(row.company);
  const contact = firstRelation(row.contact);
  const value = row.value_cents == null ? null : Number(row.value_cents);
  const estimated = row.estimated_minutes == null ? null : Number(row.estimated_minutes);
  return {
    id: row.id,
    name: row.name,
    companyId: company?.id ?? row.company_id,
    companyName: company?.name ?? null,
    contactId: contact?.id ?? row.contact_id,
    contactName: contact?.name ?? null,
    quoteId: row.quote_id ?? null,
    valueCents: value != null && Number.isFinite(value) ? value : null,
    startDate: row.start_date,
    dueDate: row.due_date,
    stage: isProjectStage(row.stage) ? row.stage : "plan",
    notes: row.notes,
    estimatedMinutes: estimated != null && Number.isFinite(estimated) ? estimated : null,
    updatedAt: row.updated_at,
  };
}

function projectRow(input: ProjectInput) {
  return {
    name: input.name,
    company_id: input.companyId,
    contact_id: input.contactId,
    value_cents: input.valueCents,
    ...(input.quoteId !== undefined ? { quote_id: input.quoteId } : {}),
    start_date: input.startDate,
    due_date: input.dueDate,
    stage: input.stage,
    notes: input.notes,
    ...(input.estimatedMinutes !== undefined ? { estimated_minutes: input.estimatedMinutes } : {}),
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

export type QuoteProject = { id: string; name: string };

/** The one project already started from a quote, or null when none exists. */
export async function getProjectForQuote(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string,
): Promise<Result<QuoteProject | null>> {
  if (!z.uuid().safeParse(quoteId).success) return { ok: true, data: null };
  const result = await query<QuoteProject | null>(() =>
    supabase
      .from("projects")
      .select("id, name")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("quote_id", quoteId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle<QuoteProject>(),
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data ?? null };
}

/** The quote a project came from, for the line on the project page. */
export async function getProjectQuoteSource(
  supabase: SupabaseClient,
  tenantId: string,
  projectId: string,
): Promise<Result<{ id: string; number: string } | null>> {
  if (!z.uuid().safeParse(projectId).success) return { ok: true, data: null };
  type RawQuote = { id: string; number: string };
  const result = await query<{ quote_id: string | null; quote: RawQuote | RawQuote[] | null } | null>(
    async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("quote_id, quote:quotes(id, number)")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("id", projectId)
        .maybeSingle<{ quote_id: string | null; quote: RawQuote | RawQuote[] | null }>();
      if (error) return { data: null, error };
      return { data, error: null };
    },
  );
  if (!result.ok) return result;
  if (!result.data?.quote_id) return { ok: true, data: null };
  const quote = Array.isArray(result.data.quote) ? (result.data.quote[0] ?? null) : result.data.quote;
  if (!quote) return { ok: true, data: null };
  return { ok: true, data: { id: result.data.quote_id, number: quote.number } };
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
      .is("deleted_at", null)
      .is("deleted_at", null)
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
  options: {
    stage?: ProjectStage | null;
    page?: number;
    filter?: ProjectStripFilter | null;
    search?: string | null;
    today?: string;
    weekStart?: string;
    order?: "newest" | "name" | "start";
    companyIds?: string[] | null;
  } = {},
): Promise<Result<{ rows: Project[]; total: number; counts: ProjectCounts; page: number; pageCount: number }>> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  return query(async () => {
    const countResults = await Promise.all(
      PROJECT_STAGES.map(async (stage) => {
        const { count, error } = await supabase
          .from("projects")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .is("deleted_at", null)
          .eq("stage", stage);
        return { stage, count: count ?? 0, error };
      }),
    );
    const failed = countResults.find((row) => row.error);
    if (failed?.error) return { data: null, error: failed.error };

    const counts = Object.fromEntries(
      countResults.map((row) => [row.stage, row.count]),
    ) as ProjectCounts;

    let filterIds: string[] | null = null;
    if (options.filter === "over-estimate") {
      const ids = await listProjectOverEstimateIds(supabase, tenantId);
      if (!ids.ok) return { data: null, error: ids.error };
      filterIds = ids.data;
    } else if (options.filter === "hours-week") {
      const from = options.weekStart ?? today;
      const ids = await listProjectWeekProjectIds(supabase, from, today);
      if (!ids.ok) return { data: null, error: ids.error };
      filterIds = ids.data;
    }

    if (filterIds && filterIds.length === 0) {
      return {
        data: {
          rows: [],
          total: 0,
          counts,
          page,
          pageCount: 1,
        },
        error: null,
      };
    }

    let request = supabase
      .from("projects")
      .select(PROJECT_SELECT, { count: "exact" })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .is("deleted_at", null);
    if (options.stage) request = request.eq("stage", options.stage);
    if (options.search) request = request.ilike("name", `%${escapeLikePattern(options.search)}%`);
    if (options.companyIds && options.companyIds.length === 0) {
      return {
        data: { rows: [], total: 0, counts, page, pageCount: 1 },
        error: null,
      };
    }
    if (options.companyIds) request = request.in("company_id", options.companyIds);
    if (options.order === "name") request = request.order("name", { ascending: true });
    else if (options.order === "start")
      request = request.order("start_date", { ascending: true, nullsFirst: false });
    if (options.filter === "active") request = request.eq("stage", "in_progress");
    if (options.filter === "profit-month") {
      const months = projectStripMonths(today);
      request = request
        .gte("start_date", months.thisMonthStart)
        .lt("start_date", months.nextMonthStart);
    }
    if (filterIds) request = request.in("id", filterIds);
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
  companyId?: string | null,
): Promise<Result<Project[]>> {
  if (!z.uuid().safeParse(id).success) return { ok: true, data: [] };
  const result = await query<RawProject[]>(async () => {
    let request = supabase
      .from("projects")
      .select(PROJECT_SELECT)
      .eq("tenant_id", tenantId)
      .is("deleted_at", null);
    if (column === "contact_id" && companyId && z.uuid().safeParse(companyId).success) {
      request = request.or(`contact_id.eq.${id},company_id.eq.${companyId}`);
    } else {
      request = request.eq(column, id);
    }
    const { data, error } = await request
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

/** Projects direct to the person, plus the person's company projects, the same set the contact Time block counts. */
export function listProjectsForContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  companyId?: string | null,
): Promise<Result<Project[]>> {
  return listProjectsBy(supabase, tenantId, "contact_id", contactId, PROJECT_PAGE_SIZE, companyId);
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

export async function saveProjectNotes(
  supabase: SupabaseClient,
  tenantId: string,
  projectId: string,
  notes: string | null,
): Promise<Result<{ saved: boolean }>> {
  if (!z.uuid().safeParse(projectId).success) return { ok: true, data: { saved: false } };
  return query(async () => {
    const { data, error } = await supabase
      .from("projects")
      .update({ notes })
      .eq("id", projectId)
      .eq("tenant_id", tenantId)
      .select("id")
      .maybeSingle();
    if (error) return { data: null, error };
    return { data: { saved: Boolean(data) }, error: null };
  });
}

export async function listProjectEvents(
  supabase: SupabaseClient,
  tenantId: string,
  projectId: string,
  limit = 50,
): Promise<Result<ProjectEvent[]>> {
  if (!z.uuid().safeParse(projectId).success) return { ok: true, data: [] };
  const result = await query<RawProjectEvent[]>(async () => {
    const { data, error } = await supabase
      .from("project_events")
      .select("id, kind, from_stage, to_stage, actor_id, actor_label, created_at")
      .eq("tenant_id", tenantId)
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(Math.min(50, Math.max(1, limit)));
    if (error) return { data: null, error };
    return { data: (data ?? []) as RawProjectEvent[], error: null };
  });
  if (!result.ok) return result;
  return {
    ok: true,
    data: result.data.map((row) => ({
      id: Number(row.id),
      kind: row.kind === "stage_changed" || row.kind === "notes_changed" ? row.kind : "created",
      fromStage: isProjectStage(row.from_stage) ? row.from_stage : null,
      toStage: isProjectStage(row.to_stage) ? row.to_stage : null,
      actorId: row.actor_id,
      actorLabel: row.actor_label,
      createdAt: row.created_at,
    })),
  };
}

export async function listProjectQuotes(
  supabase: SupabaseClient,
  tenantId: string,
  options: { companyId: string | null; contactId: string | null; limit?: number },
): Promise<Result<ProjectQuote[]>> {
  const companyId = z.uuid().safeParse(options.companyId).success ? options.companyId : null;
  const contactId = z.uuid().safeParse(options.contactId).success ? options.contactId : null;
  if (!companyId && !contactId) return { ok: true, data: [] };
  const limit = Math.min(10, Math.max(1, options.limit ?? 5));
  const result = await query<RawProjectQuote[]>(async () => {
    const quoteSelect =
      "id, number, title, status, valid_until, lines:quote_lines(quantity, unit_price_cents), contact:contacts(name)";
    const select = companyId
      ? quoteSelect.replace("contact:contacts(name)", "contact:contacts!inner(name, company_id)")
      : quoteSelect;
    let request = supabase
      .from("quotes")
      .select(select)
      .eq("tenant_id", tenantId)
      .is("deleted_at", null);
    if (companyId) request = request.eq("contacts.company_id", companyId);
    else if (contactId) request = request.eq("contact_id", contactId);
    const { data, error } = await request
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);
    if (error) return { data: null, error };
    return { data: (data ?? []) as unknown as RawProjectQuote[], error: null };
  });
  if (!result.ok) return result;
  return {
    ok: true,
    data: result.data.map((row) => ({
      id: row.id,
      number: row.number,
      title: row.title,
      statusWords: QUOTE_STATUS[row.status as QuoteStatus] ?? "Draft",
      totalCents: quoteTotalCents(
        (row.lines ?? []).map((line) => ({
          description: "",
          quantity: Number(line.quantity),
          unitPriceCents: Number(line.unit_price_cents),
        })),
      ),
      validUntil: row.valid_until,
    })),
  };
}

export async function getProjectMoney(
  supabase: SupabaseClient,
  tenantId: string,
  options: { companyId: string | null; contactId: string | null; today: string; currency?: string | null },
): Promise<Result<ProjectMoney>> {
  const companyId = z.uuid().safeParse(options.companyId).success ? options.companyId : null;
  const contactId = z.uuid().safeParse(options.contactId).success ? options.contactId : null;
  if (!companyId && !contactId) return { ok: true, data: projectMoneyTotals([], options.currency) };
  const invoices = await readInvoices(
    supabase,
    tenantId,
    { companyId, contactId },
    options.today,
  );
  if (!invoices.ok) return invoices;
  return {
    ok: true,
    data: projectMoneyTotals(
      invoices.data.map(({ detail }) => detail),
      options.currency,
    ),
  };
}

export async function getProjectVisits(
  supabase: SupabaseClient,
  tenantId: string,
  options: {
    contactId: string | null;
    timeZone: string;
    currency: string | null;
    now?: Date;
    include?: boolean;
    bookingDetailsAvailable?: boolean;
  },
): Promise<Result<ProjectVisit[]>> {
  const contactId = z.uuid().safeParse(options.contactId).success ? options.contactId : null;
  if (!options.include || !contactId) return { ok: true, data: [] };
  const visits = await getContactVisits(
    supabase,
    tenantId,
    contactId,
    options.timeZone,
    options.currency,
    options.now,
  );
  if (!visits.ok) return visits;
  return {
    ok: true,
    data: visits.data.visits.map((visit) => ({
      id: visit.id,
      title: visit.title,
      startsAt: visit.startsAt,
      day: visit.day,
      time: visit.time,
      serviceName: visit.serviceName,
      statusWords: visitStatusWords(visit.status),
      cancelled: visit.cancelled,
      href: options.bookingDetailsAvailable
        ? `/booking/details/${visit.id}`
        : `/contacts/${contactId}?tab=visits`,
    })),
  };
}

export async function getProjectLastNotesSavedAt(
  supabase: SupabaseClient,
  tenantId: string,
  projectId: string,
): Promise<Result<string | null>> {
  if (!z.uuid().safeParse(projectId).success) return { ok: true, data: null };
  const result = await query<{ created_at: string } | null>(() =>
    supabase
      .from("project_events")
      .select("created_at")
      .eq("tenant_id", tenantId)
      .eq("project_id", projectId)
      .eq("kind", "notes_changed")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle<{ created_at: string }>(),
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data?.created_at ?? null };
}

export type ProjectStripBase = {
  id: string;
  stage: ProjectStage;
  startDate: string | null;
  companyId: string | null;
  contactId: string | null;
  estimatedMinutes: number | null;
};

type RawProjectStripBase = {
  id: string;
  stage: string;
  start_date: string | null;
  company_id: string | null;
  contact_id: string | null;
  estimated_minutes: number | string | null;
};

/** Every project's strip facts in the business, for the whole-set counts. */
export async function listProjectStripBase(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<ProjectStripBase[]>> {
  const result = await query<RawProjectStripBase[]>(() =>
    supabase
      .from("projects")
      .select("id, stage, start_date, company_id, contact_id, estimated_minutes")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null),
  );
  if (!result.ok) return { ok: false, error: result.error };
  return {
    ok: true,
    data: result.data.map((row) => {
      const estimated = row.estimated_minutes == null ? null : Number(row.estimated_minutes);
      return {
        id: row.id,
        stage: isProjectStage(row.stage) ? row.stage : "plan",
        startDate: row.start_date,
        companyId: row.company_id,
        contactId: row.contact_id,
        estimatedMinutes: estimated != null && Number.isFinite(estimated) ? estimated : null,
      };
    }),
  };
}

/** The ids of every project whose logged hours are above its estimate. */
export async function listProjectOverEstimateIds(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<string[]>> {
  const result = await query<Array<{ project_id: string }>>(() =>
    supabase
      .from("project_over_estimate_projects")
      .select("project_id")
      .eq("tenant_id", tenantId),
  );
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, data: result.data.map((row) => row.project_id) };
}

/** The ids of every project with logged time between two business days. */
export async function listProjectWeekProjectIds(
  supabase: SupabaseClient,
  from: string,
  to: string,
): Promise<Result<string[]>> {
  const result = await query<Array<{ project_id?: unknown } | string>>(() =>
    supabase.rpc("project_strip_week_projects", { p_from: from, p_to: to }),
  );
  if (!result.ok) return { ok: false, error: result.error };
  const ids: string[] = [];
  for (const row of result.data ?? []) {
    const id = typeof row === "string" ? row : typeof row?.project_id === "string" ? row.project_id : null;
    if (id && z.uuid().safeParse(id).success) ids.push(id);
  }
  return { ok: true, data: [...new Set(ids)] };
}

/**
 * Each project's Job profit from the same readers the project page uses: the
 * invoice money reader by company and person, and that project's expenses.
 */
export async function getProjectJobProfits(
  supabase: SupabaseClient,
  tenantId: string,
  projects: ReadonlyArray<{ id: string; companyId: string | null; contactId: string | null }>,
  options: { today: string; currency: string | null; includeCosts: boolean },
): Promise<Result<Record<string, JobProfit>>> {
  const unique = new Map<string, { id: string; companyId: string | null; contactId: string | null }>();
  for (const project of projects) {
    if (!unique.has(project.id)) unique.set(project.id, project);
  }
  const moneyByLink = new Map<string, ProjectMoney>();
  const profits: Record<string, JobProfit> = {};
  for (const project of unique.values()) {
    const key = `${project.companyId ?? ""}|${project.contactId ?? ""}`;
    let money = moneyByLink.get(key);
    if (!money) {
      const moneyResult = await getProjectMoney(supabase, tenantId, {
        companyId: project.companyId,
        contactId: project.contactId,
        today: options.today,
      });
      if (!moneyResult.ok) return { ok: false, error: moneyResult.error };
      money = moneyResult.data;
      moneyByLink.set(key, money);
    }
    let costs: Array<{ amountCents: number; currency: string }> = [];
    if (options.includeCosts) {
      const costResult = await listExpenses(supabase, tenantId, {
        page: 1,
        pageSize: 2000,
        projectId: project.id,
      });
      if (!costResult.ok) return { ok: false, error: costResult.error };
      costs = costResult.data.rows;
    }
    profits[project.id] = jobProfit(money, costs, options.currency ?? "USD");
  }
  return { ok: true, data: profits };
}
