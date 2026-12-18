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

/** The list read. The people count comes from the database, not from fetched rows. */
export async function listCompaniesWithCounts(
  supabase: SupabaseClient,
  tenantId: string,
  options: { search?: string; limit: number; offset: number },
): Promise<Result<{ rows: CompanyListRow[]; total: number }>> {
  return query<{ rows: CompanyListRow[]; total: number }>(async () => {
    let request = supabase
      .from("companies")
      .select("*, contacts(count)", { count: "exact" })
      .eq("tenant_id", tenantId)
      .is("archived_at", null)
      .order("name", { ascending: true })
      .range(options.offset, options.offset + options.limit - 1);
    const search = options.search?.trim();
    if (search) {
      request = request.or(companySearchOrFilter(search));
    }
    const { data, error, count } = await request;
    if (error) return { data: null, error };
    const rows = (data ?? []).map(
      (row: Company & { logo_url?: string | null; contacts?: Array<{ count: number }> }) => ({
        ...row,
        logo_url: row.logo_url ?? null,
        contacts: undefined,
        people_count: Number(row.contacts?.[0]?.count ?? 0),
      }),
    );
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
