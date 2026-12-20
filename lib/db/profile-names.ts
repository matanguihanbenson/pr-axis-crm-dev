import "server-only";

import { getAdminSupabase } from "@/lib/supabase/admin";
import { query } from "./result";

/**
 * Display names for user ids that came from this tenant's own records. The
 * profiles table is self-read under RLS, so the service role reads only the
 * ids already selected inside a tenant-scoped query.
 */
export async function profileNames(ids: string[]): Promise<Map<string, string>> {
  const admin = getAdminSupabase();
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!admin || unique.length === 0) return new Map();
  const profiles = await query<Array<{ id: string; email: string; full_name: string | null }>>(
    () => admin.from("profiles").select("id, email, full_name").in("id", unique),
    "CRM_VALIDATION_FAILED",
  );
  return new Map(
    (profiles.ok ? profiles.data : []).map((row) => [
      row.id,
      (row.full_name ?? "").trim() || row.email,
    ]),
  );
}
