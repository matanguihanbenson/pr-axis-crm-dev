import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile, Tenant } from "@/lib/db/types";
import { listMyTenants, readSuspendedBusinessName, type Business } from "@/lib/db/membership";
import { AppError } from "@/lib/errors";
import { featureKey, featureIsAlwaysOn, getModuleFeature, MODULES } from "@/lib/modules";
import {
  emptyPlatformSettings,
  platformFeatureState,
  platformModuleState,
  readPlatformSettings,
} from "@/lib/db/platform-modules";
import { hasModule } from "@/lib/db/module-store";
import { getAppContext } from "@/lib/db/app-context";
import { featureKeysFromRows, moduleIdsFromRows } from "./module-flags";
import { settleScheduledPlan } from "@/lib/db/plan-change";
import { MODULE_PRODUCT_CODES } from "@/lib/payments/module-store";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { isSessionActive } from "./session-security";
import { sessionIdFromAccessToken } from "./session-claims";
import type { Result } from "@/lib/db/result";

export type SessionContext = {
  userId: string;
  email: string;
  profile: Profile;
  tenant: Tenant;
  role: Profile["role"];
  businesses: Business[];
};

/**
 * SEC-101. The proxy refuses a revoked cookie, but a server action or a route
 * handler must not trust the page guard alone. Every session loader repeats the
 * check, so a revoked token cannot reach a mutation even when its request does
 * not pass the proxy.
 */
async function sessionIsRevoked(supabase: SupabaseClient): Promise<boolean> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const sessionId = sessionIdFromAccessToken(session?.access_token);
  if (!sessionId || !session?.user) return true;
  return !(await isSessionActive(session.user.id, sessionId));
}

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
async function loadClientSession(): Promise<Result<SessionContext>> {
  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      ok: false,
      error: new AppError("CRM_CONFIG_MISSING", {
        detail: { missing: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] },
      }),
    };
  }

  // One call answers the session, the member, the business, the role and the
  // flags. A missing function falls through to the separate reads below.
  const context = await getAppContext();
  if (context) {
    if (!context.sessionActive) redirect("/login");
    const profile = context.profile;
    if (!profile) {
      return {
        ok: false,
        error: new AppError("CRM_UNAUTHORIZED", {
          detail: { reason: "No profile for this user", userId: context.userId },
        }),
      };
    }
    if (profile.role === "praxis_admin") redirect("/admin");
    if (profile.closed_at) redirect("/login");

    if (context.tenant && context.role) {
      const tenantId = context.tenant.id;
      let activeTenant = context.tenant;
      const settled = await settleScheduledPlan(tenantId, context.tenant);
      if (settled.ok && settled.data.changed) {
        const { data: reloaded } = await supabase
          .from("tenants")
          .select("*")
          .eq("id", tenantId)
          .maybeSingle<Tenant>();
        if (reloaded) activeTenant = reloaded;
      }

      return {
        ok: true,
        data: {
          userId: context.userId ?? profile.id,
          email: context.email ?? profile.email,
          profile,
          tenant: activeTenant,
          role: context.role,
          businesses: context.businesses,
        },
      };
    }

    if (context.businesses.length > 0) redirect("/choose-business");
    return {
      ok: false,
      error: new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "This login has no business it can enter", userId: context.userId },
      }),
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // One round trip for the revoked check, the profile and the memberships.
  const [revoked, loaded, memberships] = await Promise.all([
    sessionIsRevoked(supabase),
    loadProfile(supabase, user.id),
    // list_my_tenants leaves out suspended businesses and marks only the stored
    // active one. No usable active business means the user must choose one; the
    // database resolves no tenant and no other business is substituted.
    listMyTenants(supabase),
  ]);
  if (revoked) redirect("/login");
  if (!loaded.ok) return loaded;
  const profile = loaded.data;

  if (profile.role === "praxis_admin") redirect("/admin");
  if (profile.closed_at) redirect("/login");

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

  let activeTenant = tenant;
  const settled = await settleScheduledPlan(tenantId, tenant);
  if (settled.ok && settled.data.changed) {
    const { data: reloaded } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", tenantId)
      .maybeSingle<Tenant>();
    if (reloaded) activeTenant = reloaded;
  }

  return {
    ok: true,
    data: {
      userId: user.id,
      email: user.email ?? profile.email,
      profile,
      tenant: activeTenant,
      role: active.role,
      businesses: memberships.data,
    },
  };
}

export const getClientSession = cache(loadClientSession);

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
  if (await sessionIsRevoked(supabase)) redirect("/login");

  const loaded = await loadProfile(supabase, user.id);
  if (!loaded.ok) return loaded;
  const profile = loaded.data;

  if (profile.role === "praxis_admin") redirect("/admin");
  if (profile.closed_at) redirect("/login");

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
async function loadAdminSession(): Promise<Result<AdminSession>> {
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

  const [revoked, loaded] = await Promise.all([
    sessionIsRevoked(supabase),
    loadProfile(supabase, user.id),
  ]);
  if (revoked) redirect("/login");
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

export const getAdminSession = cache(loadAdminSession);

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
  if (await sessionIsRevoked(supabase)) return false;

  const { data } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle<{ role: string }>();

  return data?.role === "praxis_admin";
}

/**
 * Enabled module ids for a tenant, after the platform switch. The tenant rows
 * stay recorded while a module is off for every client; they are only filtered
 * here so restoring the platform switch brings them straight back.
 */
async function loadEnabledModuleIds(tenantId: string): Promise<string[]> {
  const context = await getAppContext();
  if (context?.tenant?.id === tenantId) return moduleIdsFromRows(context);

  const supabase = await getServerSupabase();
  if (!supabase) return [];

  const [{ data }, platform] = await Promise.all([
    supabase
      .from("tenant_modules")
      .select("module_id, enabled")
      .eq("tenant_id", tenantId),
    (async () => {
      const admin = getAdminSupabase();
      if (!admin) return emptyPlatformSettings();
      const settings = await readPlatformSettings(admin);
      return settings.ok ? settings.data : emptyPlatformSettings();
    })(),
  ]);

  const rows = new Map(
    (data ?? []).map((row) => [row.module_id as string, row.enabled === true]),
  );
  const paidCodes: readonly string[] = MODULE_PRODUCT_CODES;
  const paidOff = MODULES.filter(
    (module) => !module.alwaysOn && rows.get(module.id) !== true && paidCodes.includes(module.id),
  );
  const entitled = await Promise.all(paidOff.map((module) => hasModule(tenantId, module.id)));
  const entitledIds = new Set(paidOff.filter((_, index) => entitled[index]).map((module) => module.id));
  return MODULES.filter((module) => {
    if (!platformModuleState(platform, module.id).platformEnabled) return false;
    return module.alwaysOn || rows.get(module.id) === true || entitledIds.has(module.id);
  }).map((module) => module.id);
}

export const getEnabledModuleIds = cache(loadEnabledModuleIds);

/**
 * Enabled feature keys for a tenant in the module:feature form. A missing
 * tenant row follows the registry default, and the platform switch is applied
 * first. The client navigation and the typed-URL guard both read this.
 */
async function loadEnabledFeatureKeys(tenantId: string): Promise<string[]> {
  const context = await getAppContext();
  if (context?.tenant?.id === tenantId) return featureKeysFromRows(context);

  const supabase = await getServerSupabase();
  if (!supabase) return [];

  const [moduleIds, { data }, platform] = await Promise.all([
    loadEnabledModuleIds(tenantId),
    supabase
      .from("tenant_module_features")
      .select("module_id, feature_id, enabled")
      .eq("tenant_id", tenantId),
    (async () => {
      const admin = getAdminSupabase();
      if (!admin) return emptyPlatformSettings();
      const settings = await readPlatformSettings(admin);
      return settings.ok ? settings.data : emptyPlatformSettings();
    })(),
  ]);

  const enabledModules = new Set(moduleIds);
  const overrides = new Map(
    (data ?? []).map((row) => [
      featureKey(row.module_id as string, row.feature_id as string),
      row.enabled === true,
    ]),
  );

  const keys: string[] = [];
  for (const module of MODULES) {
    if (!enabledModules.has(module.id)) continue;
    for (const feature of module.features) {
      if (!getModuleFeature(module.id, feature.id)) continue;
      if (!platformFeatureState(platform, module.id, feature.id).platformEnabled) continue;
      const enabled = featureIsAlwaysOn(module.id, feature.id)
        ? true
        : (overrides.get(featureKey(module.id, feature.id)) ?? feature.defaultEnabled);
      if (enabled) keys.push(featureKey(module.id, feature.id));
    }
  }
  return keys;
}

export const getEnabledFeatureKeys = cache(loadEnabledFeatureKeys);
