import type { SupabaseClient } from "@supabase/supabase-js";
import { getModule, getModuleFeature } from "@/lib/modules";
import { featureIsAlwaysOn } from "@/lib/modules";
import { query, type Result } from "./result";
import {
  platformFeatureState,
  platformModuleState,
  readPlatformSettings,
} from "./platform-modules";

export type TenantModuleFeatureRow = {
  tenant_id: string;
  module_id: string;
  feature_id: string;
  enabled: boolean;
  enabled_at: string | null;
  enabled_by: string | null;
  created_at: string;
  updated_at: string;
};

export async function listTenantModuleFeatures(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<TenantModuleFeatureRow[]>> {
  return query<TenantModuleFeatureRow[]>(() =>
    supabase
      .from("tenant_module_features")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("module_id", { ascending: true })
      .order("feature_id", { ascending: true })
      .returns<TenantModuleFeatureRow[]>(),
  );
}

export async function setTenantModuleFeatureEnabled(
  supabase: SupabaseClient,
  tenantId: string,
  moduleId: string,
  featureId: string,
  enabled: boolean,
  actorId: string,
): Promise<Result<TenantModuleFeatureRow>> {
  const now = new Date().toISOString();
  return query<TenantModuleFeatureRow>(() =>
    supabase
      .from("tenant_module_features")
      .upsert(
        {
          tenant_id: tenantId,
          module_id: moduleId,
          feature_id: featureId,
          enabled,
          enabled_at: enabled ? now : null,
          enabled_by: enabled ? actorId : null,
          updated_at: now,
        },
        { onConflict: "tenant_id,module_id,feature_id" },
      )
      .select("*")
      .single<TenantModuleFeatureRow>(),
  );
}

export async function restoreTenantModuleFeatures(
  supabase: SupabaseClient,
  tenantId: string,
  moduleId: string,
): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await supabase
      .from("tenant_module_features")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("module_id", moduleId);
    return { data: null, error };
  });
}

/**
 * The effective feature state for server-side gating and workflow dispatch.
 * Platform OFF wins over every tenant setting; module OFF wins over feature ON.
 */
export async function readFeatureEnabled(
  admin: SupabaseClient,
  tenantId: string,
  moduleId: string,
  featureId: string,
): Promise<boolean> {
  const module = getModule(moduleId);
  const feature = getModuleFeature(moduleId, featureId);
  if (!module || !feature) return false;

  const settings = await readPlatformSettings(admin);
  const platform = settings.ok
    ? {
        module: platformModuleState(settings.data, moduleId),
        feature: platformFeatureState(settings.data, moduleId, featureId),
      }
    : null;
  if (platform && (!platform.module.platformEnabled || !platform.feature.platformEnabled)) {
    return false;
  }

  const moduleRow = await query<{ enabled: boolean } | null>(() =>
    admin
      .from("tenant_modules")
      .select("enabled")
      .eq("tenant_id", tenantId)
      .eq("module_id", moduleId)
      .maybeSingle<{ enabled: boolean }>(),
  );
  if (!moduleRow.ok) return false;
  if (!module.alwaysOn && moduleRow.data?.enabled !== true) return false;

  if (featureIsAlwaysOn(moduleId, featureId)) return true;

  const featureRow = await query<{ enabled: boolean } | null>(() =>
    admin
      .from("tenant_module_features")
      .select("enabled")
      .eq("tenant_id", tenantId)
      .eq("module_id", moduleId)
      .eq("feature_id", featureId)
      .maybeSingle<{ enabled: boolean }>(),
  );
  if (!featureRow.ok) return false;
  return featureRow.data?.enabled ?? feature.defaultEnabled;
}
