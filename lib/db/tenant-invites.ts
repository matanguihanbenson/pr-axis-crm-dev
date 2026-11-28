import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

export type TenantInviteRole = "client_admin" | "client_user";

export type TenantInvite = {
  id: string;
  email: string;
  role: TenantInviteRole;
  created_at: string;
  expires_at: string;
};

/** Invites that are still open: not accepted, and not past their own expiry. */
export async function listTenantInvites(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<TenantInvite[]>> {
  return query<TenantInvite[]>(
    () =>
      supabase
        .from("tenant_invites")
        .select("id, email, role, created_at, expires_at")
        .eq("tenant_id", tenantId)
        .is("accepted_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .returns<TenantInvite[]>(),
    "CRM_USER_NOT_FOUND",
  );
}

/** The row is the link's only record, so removing it is what stops the link working. */
export async function revokeTenantInvite(
  supabase: SupabaseClient,
  tenantId: string,
  inviteId: string,
): Promise<Result<string | null>> {
  const result = await query<{ email: string } | null>(
    () =>
      supabase
        .from("tenant_invites")
        .delete()
        .eq("id", inviteId)
        .eq("tenant_id", tenantId)
        .select("email")
        .maybeSingle<{ email: string }>(),
    "CRM_USER_NOT_FOUND",
  );

  if (!result.ok) return result;
  return { ok: true, data: result.data?.email ?? null };
}
