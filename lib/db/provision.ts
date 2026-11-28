import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

export async function tenantSlugIsTaken(
  admin: SupabaseClient,
  slug: string,
): Promise<Result<boolean>> {
  const found = await query<{ id: string } | null>(() =>
    admin.from("tenants").select("id").eq("slug", slug).maybeSingle<{ id: string }>(),
  );
  if (!found.ok) return found;
  return { ok: true, data: Boolean(found.data) };
}
