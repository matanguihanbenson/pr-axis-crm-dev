import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { escapeLikePattern, escapeOrValue } from "@/lib/utils/postgrest";
import type { Company } from "./types";
import { query, type Result } from "./result";

export function companySearchOrFilter(search: string): string {
  const term = escapeOrValue(search.trim());
  return `name.ilike.%${term}%,website.ilike.%${term}%`;
}

export async function listCompanies(
  supabase: SupabaseClient,
  tenantId: string,
  options: { includeArchived?: boolean; search?: string } = {},
): Promise<Result<Company[]>> {
  return query<Company[]>(() => {
    let request = supabase
      .from("companies")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("name", { ascending: true });
    if (!options.includeArchived) request = request.is("archived_at", null);
    if (options.search?.trim()) {
      request = request.or(companySearchOrFilter(options.search));
    }
    return request;
  });
}

export type CompanyListRow = Company & { people_count: number; logo_url: string | null };

type CompanyListOptions = {
  search?: string;
  limit: number;
  offset: number;
  /** Only these companies, from a filter read. Empty means no company. */
  ids?: string[];
  /** Only companies added on this day or later, as YYYY-MM-DD. */
  addedSince?: string;
  order?: "name" | "newest";
  /** The money order: these ids are already sorted and the page slices them. */
  owedIds?: string[];
};

function mapCompanyRow(
  row: Company & { logo_url?: string | null; contacts?: Array<{ count: number }> },
): CompanyListRow {
  const { contacts, ...company } = row;
  return {
    ...company,
    logo_url: row.logo_url ?? null,
    people_count: Number(contacts?.[0]?.count ?? 0),
  };
}

/** The list read. The people count comes from the database, not from fetched rows. */
export async function listCompaniesWithCounts(
  supabase: SupabaseClient,
  tenantId: string,
  options: CompanyListOptions,
): Promise<Result<{ rows: CompanyListRow[]; total: number }>> {
  const owedIds = options.owedIds;
  if (owedIds) {
    // The money order needs every owing company before it can show a page, so
    // it reads the owing set once, ordered by the ids it was handed.
    if (owedIds.length === 0) return { ok: true, data: { rows: [], total: 0 } };
    return query<{ rows: CompanyListRow[]; total: number }>(async () => {
      let request = supabase
        .from("companies")
        .select("*, contacts(count)")
        .eq("tenant_id", tenantId)
        .is("archived_at", null)
        .in("id", owedIds);
      const search = options.search?.trim();
      if (search) request = request.or(companySearchOrFilter(search));
      const { data, error } = await request;
      if (error) return { data: null, error };
      const position = new Map(owedIds.map((id, index) => [id, index]));
      const rows = (data ?? [])
        .map(mapCompanyRow)
        .sort((left, right) => (position.get(left.id) ?? 0) - (position.get(right.id) ?? 0));
      return {
        data: { rows: rows.slice(options.offset, options.offset + options.limit), total: rows.length },
        error: null,
      };
    });
  }

  return query<{ rows: CompanyListRow[]; total: number }>(async () => {
    let request = supabase
      .from("companies")
      .select("*, contacts(count)", { count: "exact" })
      .eq("tenant_id", tenantId)
      .is("archived_at", null)
      .order(options.order === "newest" ? "created_at" : "name", {
        ascending: options.order !== "newest",
      })
      .order("id", { ascending: true })
      .range(options.offset, options.offset + options.limit - 1);
    if (options.ids) {
      if (options.ids.length === 0) return { data: { rows: [], total: 0 }, error: null };
      request = request.in("id", options.ids.slice(0, 500));
    }
    if (options.addedSince) request = request.gte("created_at", `${options.addedSince}T00:00:00.000Z`);
    const search = options.search?.trim();
    if (search) {
      request = request.or(companySearchOrFilter(search));
    }
    const { data, error, count } = await request;
    if (error) return { data: null, error };
    const rows = (data ?? []).map(mapCompanyRow);
    return { data: { rows, total: count ?? rows.length }, error: null };
  });
}

export async function countCompanies(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<number>> {
  return query<number>(async () => {
    const { count, error } = await supabase
      .from("companies")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("archived_at", null);
    return { data: count, error };
  });
}

export function listCompanyChoices(supabase: SupabaseClient, tenantId: string, search: string) {
  return query<Pick<Company, "id" | "name">[]>(() => supabase.from("companies")
    .select("id,name")
    .eq("tenant_id", tenantId)
    .is("archived_at", null)
    .ilike("name", `%${escapeLikePattern(search)}%`)
    .order("name")
    .order("id")
    .limit(50));
}

export type NewCompany = {
  name: string;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  notes?: string | null;
};

/**
 * A same-named company is offered back rather than refused: two real businesses
 * can share a name, and the caller can either use the existing row or rename.
 */
export async function createCompany(
  supabase: SupabaseClient,
  tenantId: string,
  input: NewCompany,
): Promise<Result<{ company: Company; existing: boolean }>> {
  const { data, error } = await supabase
    .from("companies")
    .insert({
      tenant_id: tenantId,
      name: input.name,
      phone: input.phone ?? null,
      email: input.email ?? null,
      website: input.website ?? null,
      notes: input.notes ?? null,
    })
    .select("*")
    .single<Company>();

  if (!error && data) return { ok: true, data: { company: data, existing: false } };

  if (error?.code === "23505") {
    const found = await query<Company | null>(() =>
      supabase
        .from("companies")
        .select("*")
        .eq("tenant_id", tenantId)
        .ilike("name", input.name.trim())
        .maybeSingle<Company>(),
    );
    if (!found.ok) return found;
    if (found.data) return { ok: true, data: { company: found.data, existing: true } };
  }

  return {
    ok: false,
    error: new AppError("CRM_PIPELINE_SAVE_FAILED", {
      detail: { table: "companies", code: error?.code, message: error?.message },
    }),
  };
}

export async function getCompany(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
): Promise<Result<Company | null>> {
  return query<Company | null>(() =>
    supabase
      .from("companies")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("id", companyId)
      .maybeSingle<Company>(),
  );
}

export async function updateCompany(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
  patch: Partial<NewCompany>,
): Promise<Result<Company>> {
  return query<Company>(() =>
    supabase
      .from("companies")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", companyId)
      .select("*")
      .single<Company>(),
  );
}

export type CompanyLogoRow = { id: string; logo_url: string | null };

export async function getCompanyLogo(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
): Promise<Result<CompanyLogoRow | null>> {
  return query<CompanyLogoRow | null>(() =>
    supabase
      .from("companies")
      .select("id, logo_url")
      .eq("tenant_id", tenantId)
      .eq("id", companyId)
      .maybeSingle<CompanyLogoRow>(),
  );
}

export async function setCompanyLogo(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
  logoUrl: string | null,
): Promise<Result<CompanyLogoRow>> {
  return query<CompanyLogoRow>(() =>
    supabase
      .from("companies")
      .update({ logo_url: logoUrl, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", companyId)
      .select("id, logo_url")
      .single<CompanyLogoRow>(),
  );
}

export async function setCompanyArchived(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
  archived: boolean,
): Promise<Result<Company>> {
  return query<Company>(() =>
    supabase
      .from("companies")
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq("tenant_id", tenantId)
      .eq("id", companyId)
      .select("*")
      .single<Company>(),
  );
}

export async function deleteCompany(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await supabase
      .from("companies")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("id", companyId)
      .not("archived_at", "is", null);
    return { data: null, error };
  });
}

export async function setContactCompany(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  companyId: string | null,
): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await supabase
      .from("contacts")
      .update({ company_id: companyId })
      .eq("tenant_id", tenantId)
      .eq("id", contactId);
    return { data: null, error };
  });
}
