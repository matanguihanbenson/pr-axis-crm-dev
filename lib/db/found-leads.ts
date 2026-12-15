import type { SupabaseClient } from "@supabase/supabase-js";
import type { FoundPlaceRow } from "@/lib/found-leads";
import { query, type Result } from "./result";

export type FoundSaveRow = {
  status: "created" | "taken" | "duplicate";
  contact_id: string | null;
  name: string | null;
};

/** The saved answer for this business and search, or null when there is none. */
export async function readFoundCache(
  supabase: SupabaseClient,
  tenantId: string,
  cacheKey: string,
): Promise<Result<FoundPlaceRow[] | null>> {
  return query<FoundPlaceRow[] | null>(() =>
    supabase
      .from("lead_found_search_cache")
      .select("rows")
      .eq("tenant_id", tenantId)
      .eq("cache_key", cacheKey)
      .maybeSingle<{ rows: FoundPlaceRow[] }>()
      .then(({ data, error }) => ({ data: data?.rows ?? null, error })),
  );
}

/** Save the scored answer. A repeat search reads this row, not the map. */
export async function writeFoundCache(
  supabase: SupabaseClient,
  tenantId: string,
  cacheKey: string,
  rows: FoundPlaceRow[],
): Promise<Result<{ cache_key: string }>> {
  return query<{ cache_key: string }>(() =>
    supabase
      .from("lead_found_search_cache")
      .upsert(
        {
          tenant_id: tenantId,
          cache_key: cacheKey,
          rows,
          fetched_at: new Date().toISOString(),
        },
        { onConflict: "tenant_id,cache_key" },
      )
      .select("cache_key")
      .single<{ cache_key: string }>(),
  );
}

/** Only the keys still taken. The claim table never gives a business a name. */
export async function takenPlaceKeys(
  supabase: SupabaseClient,
  tenantId: string,
  keys: string[],
): Promise<Result<string[]>> {
  if (keys.length === 0) return { ok: true, data: [] };
  return query<string[]>(() =>
    supabase.rpc("lead_found_taken_keys", {
      p_tenant: tenantId,
      p_keys: keys,
    }),
  );
}

/** Take one search from today's plan allowance, atomically. */
export async function useFoundSearch(
  supabase: SupabaseClient,
  tenantId: string,
  day: string,
): Promise<Result<{ allowed: boolean; used: number; remaining: number | null }>> {
  return query<{ allowed: boolean; used: number; remaining: number | null }>(() =>
    supabase
      .rpc("lead_found_use_search", { p_tenant: tenantId, p_day: day })
      .single<{ allowed: boolean; used: number; remaining: number | null }>(),
  );
}

/** Claim the place and create the lead with source Found in one transaction. */
export async function saveFoundLead(
  supabase: SupabaseClient,
  tenantId: string,
  input: {
    placeKey: string;
    name: string;
    phone: string;
    notes: string;
  },
): Promise<Result<FoundSaveRow>> {
  return query<FoundSaveRow>(() =>
    supabase
      .rpc("lead_found_save_lead", {
        p_tenant: tenantId,
        p_place_key: input.placeKey,
        p_name: input.name,
        p_phone: input.phone,
        p_email: null,
        p_notes: input.notes,
        p_next_action: "Review this lead",
      })
      .single<FoundSaveRow>(),
  );
}
