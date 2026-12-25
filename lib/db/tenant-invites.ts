import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

export type TenantInviteRole = "client_admin" | "client_user";

export type TenantInvite = {
  id: string;
  email: string;
  role: TenantInviteRole;
  created_at: string;
  sent_at: string | null;
  expires_at: string;
};

/**
 * Invites that are still open: not accepted, and by default not past their own
 * expiry. The Team screen opts in to expired rows so it can show them and offer
 * resend or cancel; admin callers keep the default open-only list.
 */
export async function listTenantInvites(
  supabase: SupabaseClient,
  tenantId: string,
  options: { includeExpired?: boolean } = {},
): Promise<Result<TenantInvite[]>> {
  return query<TenantInvite[]>(() => {
    let request = supabase
      .from("tenant_invites")
      .select("id, email, role, created_at, sent_at, expires_at")
      .eq("tenant_id", tenantId)
      .is("accepted_at", null);
    if (!options.includeExpired) {
      request = request.gt("expires_at", new Date().toISOString());
    }
    return request
      .order("created_at", { ascending: false })
      .returns<TenantInvite[]>();
  }, "CRM_USER_NOT_FOUND");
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
