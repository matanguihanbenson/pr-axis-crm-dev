import "server-only";

import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile, Tenant } from "@/lib/db/types";
import { listMyTenants, readSuspendedBusinessName, type Business } from "@/lib/db/membership";
import { AppError } from "@/lib/errors";
import { getServerSupabase } from "@/lib/supabase/server";
import type { Result } from "@/lib/db/result";

export type SessionContext = {
  userId: string;
  email: string;
  profile: Profile;
  tenant: Tenant;
  role: Profile["role"];
  businesses: Business[];
};

async function loadProfile(
  supabase: SupabaseClient,
  userId: string,
): Promise<Result<Profile>> {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle<Profile>();

  if (error) {
    return {
      ok: false,
      error: new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: error.message, userId },
      }),
    };
  }

  if (!profile) {
    return {
      ok: false,
      error: new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "No profile for this user", userId },
      }),
    };
  }

  return { ok: true, data: profile };
}

/**
 * Resolve the signed-in client user, their profile and their tenant. Signed-out
 * visitors are redirected to the login page. A missing configuration or profile
 * comes back as a typed error so the screen can explain the fix.
 */
export async function getClientSession(): Promise<Result<SessionContext>> {
  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      ok: false,
      error: new AppError("CRM_CONFIG_MISSING", {
        detail: { missing: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] },
      }),
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const loaded = await loadProfile(supabase, user.id);
  if (!loaded.ok) return loaded;
  const profile = loaded.data;

  if (profile.role === "praxis_admin") redirect("/admin");

  // list_my_tenants leaves out suspended businesses and marks only the stored
  // active one. No usable active business means the user must choose one; the
  // database resolves no tenant and no other business is substituted.
  const memberships = await listMyTenants(supabase);
  if (!memberships.ok) return { ok: false, error: memberships.error };

  const active = memberships.data.find((business) => business.isActive);
  if (!active) {
    if (memberships.data.length > 0) redirect("/choose-business");
    return {
      ok: false,
      error: new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "This login has no business it can enter", userId: user.id },
      }),
    };
  }

  const tenantId = active.tenantId;
  const { data: tenant, error: tenantError } = await supabase
    .from("tenants")
    .select("*")
    .eq("id", tenantId)
    .maybeSingle<Tenant>();

  if (tenantError || !tenant) {
    return {
      ok: false,
      error: new AppError("CRM_TENANT_NOT_FOUND", {
        detail: { tenantId, reason: tenantError?.message },
      }),
    };
  }

  return {
    ok: true,
    data: {
      userId: user.id,
      email: user.email ?? profile.email,
      profile,
      tenant,
      role: active.role,
      businesses: memberships.data,
    },
  };
}

export type BusinessChoice = {
  businesses: Business[];
  suspendedBusinessName: string | null;
};

/** The signed-in client who must pick a usable business before the app renders. */
export async function getBusinessChoice(): Promise<Result<BusinessChoice>> {
  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      ok: false,
      error: new AppError("CRM_CONFIG_MISSING", {
        detail: { missing: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] },
      }),
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const loaded = await loadProfile(supabase, user.id);
  if (!loaded.ok) return loaded;
  const profile = loaded.data;

  if (profile.role === "praxis_admin") redirect("/admin");

  const memberships = await listMyTenants(supabase);
  if (!memberships.ok) return { ok: false, error: memberships.error };

  if (memberships.data.some((business) => business.isActive)) redirect("/dashboard");

  if (memberships.data.length === 0) {
    return {
      ok: false,
      error: new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "This login has no business it can enter", userId: user.id },
      }),
    };
  }

  let suspendedBusinessName: string | null = null;
  if (profile.active_tenant_id) {
    const suspended = await readSuspendedBusinessName(supabase);
    if (!suspended.ok) return { ok: false, error: suspended.error };
    suspendedBusinessName = suspended.data;
  }

  return {
    ok: true,
    data: {
      businesses: memberships.data,
      suspendedBusinessName,
    },
  };
}

export type AdminSession = {
  userId: string;
  email: string;
  profile: Profile;
};

/** The signed-in pr-axis admin. Any other role is sent to their own app. */
export async function getAdminSession(): Promise<Result<AdminSession>> {
  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      ok: false,
      error: new AppError("CRM_CONFIG_MISSING", {
        detail: { missing: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] },
      }),
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const loaded = await loadProfile(supabase, user.id);
  if (!loaded.ok) return loaded;
  const profile = loaded.data;

  if (profile.role !== "praxis_admin") {
    return {
      ok: false,
      error: new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Role cannot open the admin app", role: profile.role, userId: user.id },
      }),
    };
  }

  return {
    ok: true,
    data: {
      userId: user.id,
      email: user.email ?? profile.email,
      profile,
    },
  };
}

/**
 * Whether the visitor is a signed-in pr-axis admin, without redirecting. The
 * public booking page uses it to decide if ?test=1 may run.
 */
export async function isSignedInAdmin(): Promise<boolean> {
  const supabase = await getServerSupabase();
  if (!supabase) return false;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { data } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle<{ role: string }>();

  return data?.role === "praxis_admin";
}

/** Enabled module ids for a tenant, from tenant_modules. */
export async function getEnabledModuleIds(tenantId: string): Promise<string[]> {
  const supabase = await getServerSupabase();
  if (!supabase) return [];
  const { data } = await supabase
    .from("tenant_modules")
    .select("module_id")
    .eq("tenant_id", tenantId)
    .eq("enabled", true);
  return (data ?? []).map((row) => row.module_id as string);
}
