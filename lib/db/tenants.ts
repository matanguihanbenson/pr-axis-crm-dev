import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tenant } from "./types";
import { query, type Result } from "./result";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getTenantById(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Tenant | null>> {
  // A path segment that is not an id (for example /admin/clients/new before
  // the provisioning page exists) must read as "no such client" rather than
  // being sent to Postgres, which answers with an invalid-uuid error.
  if (!UUID_PATTERN.test(tenantId)) return { ok: true, data: null };

  return query<Tenant | null>(() =>
    supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle<Tenant>(),
  );
}

export async function getTenantBySlug(
  supabase: SupabaseClient,
  slug: string,
): Promise<Result<Tenant | null>> {
  return query<Tenant | null>(() =>
    supabase.from("tenants").select("*").eq("slug", slug).maybeSingle<Tenant>(),
  );
}
