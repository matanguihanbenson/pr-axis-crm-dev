import "server-only";

import type { TenantUser } from "@/lib/clients/team";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";

/**
 * The client's team, owner first. Last sign-in lives in auth.users, which only
 * the service role can read, so this goes through the one function granted for
 * it rather than a second auth query in the page.
 */
export async function listTenantUsers(tenantId: string): Promise<Result<TenantUser[]>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  return query<TenantUser[]>(
    () => admin.rpc("admin_list_tenant_users", { p_tenant_id: tenantId }),
    "CRM_USER_NOT_FOUND",
  );
}
