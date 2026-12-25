import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { hasSessionCookie } from "@/lib/auth/session-cookie";
import type { Profile, Role, Tenant } from "@/lib/db/types";
import type { Business } from "@/lib/db/membership";
import type { PlatformFeatureRow, PlatformModuleRow, PlatformSettings } from "@/lib/db/platform-modules";
import { getServerSupabase } from "@/lib/supabase/server";

export type ContextModuleRow = { module_id: string; enabled: boolean };
export type ContextFeatureRow = { module_id: string; feature_id: string; enabled: boolean };
export type ContextPlatformModuleRow = {
  module_id: string;
  platform_enabled: boolean;
  default_enabled: boolean | null;
};

/**
 * The one answer every section of a request shares: the live session, the
 * member, the active business, the plan and the module and feature rows. It
 * comes from `app_context()` in one round trip. `null` means the function is
 * missing or failed, and the caller must use the older separate reads.
 */
export type AppContext = {
  sessionActive: boolean;
  userId: string | null;
  email: string | null;
  profile: Profile | null;
  tenant: Tenant | null;
  role: Role | null;
  businesses: Business[];
  modules: ContextModuleRow[];
  features: ContextFeatureRow[];
  platform: PlatformSettings;
  entitlements: string[];
};

type RawContext = {
  session_active?: unknown;
  user_id?: unknown;
  email?: unknown;
  profile?: unknown;
  tenant?: unknown;
  role?: unknown;
  businesses?: unknown;
  modules?: unknown;
  features?: unknown;
  entitlements?: unknown;
  platform_modules?: unknown;
  platform_features?: unknown;
};

function list<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function platformFromRows(
  modules: ContextPlatformModuleRow[],
  features: Array<ContextPlatformModuleRow & { feature_id: string }>,
): PlatformSettings {
  return {
    modules: new Map(
      modules.map((row): [string, PlatformModuleRow] => [
        row.module_id,
        { ...row, updated_at: "", updated_by: null },
      ]),
    ),
    features: new Map(
      features.map((row): [string, PlatformFeatureRow] => [
        `${row.module_id}:${row.feature_id}`,
        { ...row, updated_at: "", updated_by: null },
      ]),
    ),
  };
}

async function loadAppContext(): Promise<AppContext | null> {
  // A signed-out visitor, a bot on a wrong address and a health ping carry no
  // session cookie. Calling app_context() without one is refused by the
  // database, and that refusal is a log line per request we pay for and never
  // read. Nothing to answer means nothing to ask.
  const cookieStore = await cookies();
  if (!hasSessionCookie(cookieStore.getAll())) return null;

  const supabase = await getServerSupabase();
  if (!supabase) return null;

  const { data, error } = await supabase.rpc("app_context");
  if (error) {
    // A missing migration must never break a page; the caller falls back to the
    // older separate reads.
    console.error("[app_context_unavailable]", error.code ?? "", error.message);
    return null;
  }
  if (!data || typeof data !== "object") return null;

  const raw = data as RawContext;
  const businesses = list<{
    tenant_id: string;
    business_name: string;
    role: string;
    is_active: boolean;
    logo_url: string | null;
  }>(raw.businesses).map(
    (row): Business => ({
      tenantId: row.tenant_id,
      businessName: row.business_name,
      role: row.role === "client_user" ? "client_user" : "client_admin",
      isActive: row.is_active === true,
      logoUrl: row.logo_url ?? null,
    }),
  );

  const platformModules = list<ContextPlatformModuleRow>(raw.platform_modules);
  const platformFeatures = list<ContextPlatformModuleRow & { feature_id: string }>(
    raw.platform_features,
  );

  return {
    sessionActive: raw.session_active === true,
    userId: typeof raw.user_id === "string" ? raw.user_id : null,
    email: typeof raw.email === "string" ? raw.email : null,
    profile: (raw.profile as Profile | null) ?? null,
    tenant: (raw.tenant as Tenant | null) ?? null,
    role: (raw.role as Role | null) ?? null,
    businesses,
    modules: list<ContextModuleRow>(raw.modules),
    features: list<ContextFeatureRow>(raw.features),
    platform: platformFromRows(platformModules, platformFeatures),
    entitlements: list<{ module_code: string }>(raw.entitlements).map((row) => row.module_code),
  };
}

/** One call per request, shared by the session and every module check. */
export const getAppContext = cache(loadAppContext);
