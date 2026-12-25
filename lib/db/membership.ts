import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { TenantPlan } from "./types";
import { query, type Result } from "./result";

export type MemberRole = "client_admin" | "client_user";

export type Business = {
  tenantId: string;
  businessName: string;
  role: MemberRole;
  isActive: boolean;
  logoUrl?: string | null;
};



/**
 * Writes a membership and fills the profile's home and active tenant only when
 * they are empty, so a login already working somewhere is not pulled out of it.
 */
export async function linkMembership(
  client: SupabaseClient,
  input: { tenantId: string; userId: string; role: MemberRole },
): Promise<Result<null>> {
  const linked = await query<null>(async () => {
    const { error } = await client
      .from("tenant_members")
      .upsert(
        { user_id: input.userId, tenant_id: input.tenantId, role: input.role },
        { onConflict: "user_id,tenant_id" },
      );
    return { data: null, error };
  });
  if (!linked.ok) return linked;

  const profile = await query<{ tenant_id: string | null; active_tenant_id: string | null } | null>(
    () =>
      client
        .from("profiles")
        .select("tenant_id, active_tenant_id")
        .eq("id", input.userId)
        .maybeSingle<{ tenant_id: string | null; active_tenant_id: string | null }>(),
  );
  if (!profile.ok) return profile;

  const patch: { tenant_id?: string; active_tenant_id?: string } = {};
  if (!profile.data?.tenant_id) patch.tenant_id = input.tenantId;
  if (!profile.data?.active_tenant_id) patch.active_tenant_id = input.tenantId;
  if (Object.keys(patch).length === 0) return { ok: true, data: null };

  return query<null>(async () => {
    const { error } = await client.from("profiles").update(patch).eq("id", input.userId);
    return { data: null, error };
  });
}

/** The business named by profiles.active_tenant_id while that membership is suspended. */
export async function readSuspendedBusinessName(
  client: SupabaseClient,
): Promise<Result<string | null>> {
  const result = await query<string | null>(() => client.rpc("my_suspended_active_tenant"));
  if (!result.ok) return result;
  return { ok: true, data: result.data ?? null };
}

/** Logos for the switch overlay. The ids come only from listMyTenants for this user, so this reads no business the user cannot enter. */
export async function readBusinessLogos(
  admin: SupabaseClient,
  tenantIds: string[],
): Promise<Result<Record<string, string | null>>> {
  if (tenantIds.length === 0) return { ok: true, data: {} };
  const result = await query<Array<{ id: string; logo_url: string | null }>>(() =>
    admin.from("tenants").select("id, logo_url").in("id", tenantIds),
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: Object.fromEntries((result.data ?? []).map((row) => [row.id, row.logo_url])),
  };
}

/**
 * Plans for the owner's business list. The ids come only from listMyTenants for
 * this user, so this reads no business the user cannot enter.
 */
export async function readBusinessPlans(
  admin: SupabaseClient,
  tenantIds: string[],
): Promise<Result<Record<string, TenantPlan | null>>> {
  if (tenantIds.length === 0) return { ok: true, data: {} };
  const result = await query<Array<{ id: string; plan: string | null }>>(() =>
    admin.from("tenants").select("id, plan").in("id", tenantIds),
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: Object.fromEntries(
      (result.data ?? []).map((row) => [
        row.id,
        row.plan === "starter" || row.plan === "crm_system" || row.plan === "full_automate"
          ? row.plan
          : null,
      ]),
    ),
  };
}

/** Every business this login can enter, with the active one marked. */
export async function listMyTenants(client: SupabaseClient): Promise<Result<Business[]>> {
  const result = await query<
    Array<{ tenant_id: string; business_name: string; role: MemberRole; is_active: boolean }>
  >(() => client.rpc("list_my_tenants"));

  if (!result.ok) return result;

  return {
    ok: true,
    data: (result.data ?? []).map((row) => ({
      tenantId: row.tenant_id,
      businessName: row.business_name,
      role: row.role,
      isActive: row.is_active,
    })),
  };
}
