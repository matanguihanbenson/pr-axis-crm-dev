import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tenant } from "@/lib/db/types";
import { query, type Result } from "@/lib/db/result";
import { AppError } from "@/lib/errors";
import { readOnboardingGrant } from "@/lib/onboarding-session";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export type OnboardingAccess = {
  tenant: Tenant;
  actorId: string | null;
  mode: "session" | "code";
};

async function loadTenant(admin: SupabaseClient, tenantId: string): Promise<Result<Tenant>> {
  const tenant = await query<Tenant | null>(() =>
    admin.from("tenants").select("*").eq("id", tenantId).maybeSingle<Tenant>(),
  );
  if (!tenant.ok) return tenant;
  if (!tenant.data) throw new AppError("CRM_TENANT_NOT_FOUND");
  return { ok: true, data: tenant.data };
}

async function ownerForTenant(admin: SupabaseClient, tenantId: string): Promise<string | null> {
  const owner = await query<{ user_id: string } | null>(() =>
    admin
      .from("tenant_members")
      .select("user_id")
      .eq("tenant_id", tenantId)
      .eq("role", "client_admin")
      .maybeSingle<{ user_id: string }>(),
  );
  return owner.ok ? (owner.data?.user_id ?? null) : null;
}

async function sessionAccess(
  admin: SupabaseClient,
): Promise<Result<OnboardingAccess> | null> {
  const supabase = await getServerSupabase();
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const membership = await query<Array<{ tenant_id: string }>>(() =>
    admin.from("tenant_members").select("tenant_id").eq("user_id", user.id),
  );
  if (!membership.ok) return membership;

  for (const row of membership.data) {
    const tenant = await loadTenant(admin, row.tenant_id);
    if (!tenant.ok) return tenant;
    if (tenant.data.status === "onboarding" || tenant.data.status === "ready_for_review") {
      return { ok: true, data: { tenant: tenant.data, actorId: user.id, mode: "session" } };
    }
  }
  return null;
}

export const NO_ACCESS = new AppError("CRM_UNAUTHORIZED", {
  detail: { reason: "The onboarding code was not verified, or it has expired." },
});

/**
 * The stepper for an invited client. A code grant wins over a session: the
 * person may be signed in to their own business and still hold another
 * tenant's invite, and the [slug] page and its actions must follow the invite.
 */
export async function resolveOnboardingAccess(): Promise<Result<OnboardingAccess>> {
  const admin = getAdminSupabase();
  if (!admin) {
    return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };
  }

  const grant = await readOnboardingGrant();
  if (grant) {
    const tenant = await loadTenant(admin, grant.tenantId);
    if (!tenant.ok) return tenant;
    if (tenant.data.status === "onboarding" || tenant.data.status === "ready_for_review") {
      return {
        ok: true,
        data: {
          tenant: tenant.data,
          actorId: await ownerForTenant(admin, tenant.data.id),
          mode: "code",
        },
      };
    }
  }

  const session = await sessionAccess(admin);
  return session ?? { ok: false, error: NO_ACCESS };
}

/** The self-serve route resolves from the signed-in owner only. */
export async function resolveSessionOnboardingAccess(): Promise<Result<OnboardingAccess>> {
  const admin = getAdminSupabase();
  if (!admin) {
    return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };
  }
  const session = await sessionAccess(admin);
  return session ?? { ok: false, error: NO_ACCESS };
}
