import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedSettings, clearSettingsCache, forgetCachedSettings } from "@/lib/cache/settings";
import { getAdminSupabase } from "@/lib/supabase/admin";
import {
  MODULES,
  featureIsAlwaysOn,
  getModule,
  getModuleFeature,
  type ModuleFeature,
  type ModuleId,
} from "@/lib/modules";
import type { Result } from "./result";
import { query } from "./result";

export type PlatformModuleRow = {
  module_id: string;
  platform_enabled: boolean;
  default_enabled: boolean | null;
  updated_at: string;
  updated_by: string | null;
};

export type PlatformFeatureRow = {
  module_id: string;
  feature_id: string;
  platform_enabled: boolean;
  default_enabled: boolean | null;
  updated_at: string;
  updated_by: string | null;
};

export type PlatformSettings = {
  modules: Map<string, PlatformModuleRow>;
  features: Map<string, PlatformFeatureRow>;
};

export function emptyPlatformSettings(): PlatformSettings {
  return { modules: new Map(), features: new Map() };
}

export function platformFeatureKey(moduleId: string, featureId: string): string {
  return `${moduleId}:${featureId}`;
}

const PLATFORM_SETTINGS_KEY = "platform-settings";

/**
 * One read of both platform tables. A missing row means on, and the registry
 * default. The result is held for SETTINGS_CACHE_TTL_MS and cleared by every
 * platform switch save, so a toggle shows on the next render.
 */
export async function readPlatformSettings(
  admin: SupabaseClient,
): Promise<Result<PlatformSettings>> {
  const settings = await cachedSettings(PLATFORM_SETTINGS_KEY, () =>
    readPlatformSettingsFromStore(admin),
  );
  if (!settings.ok) forgetCachedSettings(PLATFORM_SETTINGS_KEY);
  return settings;
}

async function readPlatformSettingsFromStore(
  admin: SupabaseClient,
): Promise<Result<PlatformSettings>> {
  const [modules, features] = await Promise.all([
    query<PlatformModuleRow[]>(() =>
      admin.from("platform_modules").select("*").returns<PlatformModuleRow[]>(),
    ),
    query<PlatformFeatureRow[]>(() =>
      admin.from("platform_module_features").select("*").returns<PlatformFeatureRow[]>(),
    ),
  ]);

  if (!modules.ok) return modules;
  if (!features.ok) return features;

  return {
    ok: true,
    data: {
      modules: new Map(modules.data.map((row) => [row.module_id, row])),
      features: new Map(
        features.data.map((row) => [platformFeatureKey(row.module_id, row.feature_id), row]),
      ),
    },
  };
}

export function platformModuleState(settings: PlatformSettings, moduleId: string) {
  const module = getModule(moduleId);
  const row = settings.modules.get(moduleId);
  return {
    platformEnabled: row?.platform_enabled ?? true,
    defaultEnabled: row?.default_enabled ?? module?.defaultEnabled ?? false,
  };
}

export function platformFeatureState(
  settings: PlatformSettings,
  moduleId: string,
  featureId: string,
) {
  const feature = getModuleFeature(moduleId, featureId);
  const row = settings.features.get(platformFeatureKey(moduleId, featureId));
  return {
    platformEnabled: row?.platform_enabled ?? true,
    defaultEnabled: row?.default_enabled ?? feature?.defaultEnabled ?? false,
  };
}

export async function platformModuleIsOn(admin: SupabaseClient, moduleId: string): Promise<boolean> {
  const settings = await readPlatformSettings(admin);
  return settings.ok ? platformModuleState(settings.data, moduleId).platformEnabled : true;
}

export async function platformFeatureIsOn(
  admin: SupabaseClient,
  moduleId: string,
  featureId: string,
): Promise<boolean> {
  const settings = await readPlatformSettings(admin);
  return settings.ok
    ? platformFeatureState(settings.data, moduleId, featureId).platformEnabled
    : true;
}

/**
 * The module ids a newly created tenant starts with. A platform default wins
 * over the registry default; always-on modules are always included.
 */
export function newTenantModuleIds(settings: PlatformSettings): ModuleId[] {
  return MODULES.filter((module) => {
    if (module.alwaysOn) return true;
    return platformModuleState(settings, module.id).defaultEnabled;
  }).map((module) => module.id);
}

/** The defaults the Add client form starts from. */
export async function readNewTenantModuleIds(): Promise<ModuleId[]> {
  const admin = getAdminSupabase();
  if (!admin) return MODULES.filter((module) => module.defaultEnabled).map((module) => module.id);
  const settings = await readPlatformSettings(admin);
  return newTenantModuleIds(settings.ok ? settings.data : emptyPlatformSettings());
}

/** The resolved feature default for a new tenant, before the platform row is read. */
export function featureDefault(
  settings: PlatformSettings,
  moduleId: string,
  featureId: string,
): boolean {
  return platformFeatureState(settings, moduleId, featureId).defaultEnabled;
}

export async function setPlatformModuleEnabled(
  admin: SupabaseClient,
  moduleId: string,
  enabled: boolean,
  actorId: string,
): Promise<Result<PlatformModuleRow>> {
  const current = await query<PlatformModuleRow | null>(() =>
    admin
      .from("platform_modules")
      .select("*")
      .eq("module_id", moduleId)
      .maybeSingle<PlatformModuleRow>(),
  );
  if (!current.ok) return current;

  const saved = await query<PlatformModuleRow>(() =>
    admin
      .from("platform_modules")
      .upsert(
        {
          module_id: moduleId,
          platform_enabled: enabled,
          default_enabled: current.data?.default_enabled ?? null,
          updated_at: new Date().toISOString(),
          updated_by: actorId,
        },
        { onConflict: "module_id" },
      )
      .select("*")
      .single<PlatformModuleRow>(),
  );
  if (saved.ok) clearSettingsCache();
  return saved;
}

export async function setPlatformModuleDefault(
  admin: SupabaseClient,
  moduleId: string,
  enabled: boolean,
  actorId: string,
): Promise<Result<PlatformModuleRow>> {
  const current = await query<PlatformModuleRow | null>(() =>
    admin
      .from("platform_modules")
      .select("*")
      .eq("module_id", moduleId)
      .maybeSingle<PlatformModuleRow>(),
  );
  if (!current.ok) return current;

  const saved = await query<PlatformModuleRow>(() =>
    admin
      .from("platform_modules")
      .upsert(
        {
          module_id: moduleId,
          platform_enabled: current.data?.platform_enabled ?? true,
          default_enabled: enabled,
          updated_at: new Date().toISOString(),
          updated_by: actorId,
        },
        { onConflict: "module_id" },
      )
      .select("*")
      .single<PlatformModuleRow>(),
  );
  if (saved.ok) clearSettingsCache();
  return saved;
}

export async function setPlatformFeatureEnabled(
  admin: SupabaseClient,
  moduleId: string,
  featureId: string,
  enabled: boolean,
  actorId: string,
): Promise<Result<PlatformFeatureRow>> {
  const current = await query<PlatformFeatureRow | null>(() =>
    admin
      .from("platform_module_features")
      .select("*")
      .eq("module_id", moduleId)
      .eq("feature_id", featureId)
      .maybeSingle<PlatformFeatureRow>(),
  );
  if (!current.ok) return current;

  const saved = await query<PlatformFeatureRow>(() =>
    admin
      .from("platform_module_features")
      .upsert(
        {
          module_id: moduleId,
          feature_id: featureId,
          platform_enabled: enabled,
          default_enabled: current.data?.default_enabled ?? null,
          updated_at: new Date().toISOString(),
          updated_by: actorId,
        },
        { onConflict: "module_id,feature_id" },
      )
      .select("*")
      .single<PlatformFeatureRow>(),
  );
  if (saved.ok) clearSettingsCache();
  return saved;
}

export async function setPlatformFeatureDefault(
  admin: SupabaseClient,
  moduleId: string,
  featureId: string,
  enabled: boolean,
  actorId: string,
): Promise<Result<PlatformFeatureRow>> {
  const current = await query<PlatformFeatureRow | null>(() =>
    admin
      .from("platform_module_features")
      .select("*")
      .eq("module_id", moduleId)
      .eq("feature_id", featureId)
      .maybeSingle<PlatformFeatureRow>(),
  );
  if (!current.ok) return current;

  const saved = await query<PlatformFeatureRow>(() =>
    admin
      .from("platform_module_features")
      .upsert(
        {
          module_id: moduleId,
          feature_id: featureId,
          platform_enabled: current.data?.platform_enabled ?? true,
          default_enabled: enabled,
          updated_at: new Date().toISOString(),
          updated_by: actorId,
        },
        { onConflict: "module_id,feature_id" },
      )
      .select("*")
      .single<PlatformFeatureRow>(),
  );
  if (saved.ok) clearSettingsCache();
  return saved;
}

export type TenantFeatureDefault = {
  module_id: string;
  feature_id: string;
  enabled: boolean;
};

/** The resolved feature rows for a new tenant, from the registry and platform defaults. */
export function tenantFeatureDefaults(settings: PlatformSettings): TenantFeatureDefault[] {
  return MODULES.flatMap((module) =>
    module.features.map((feature) => ({
      module_id: module.id,
      feature_id: feature.id,
      enabled: featureIsAlwaysOn(module.id, feature.id)
        ? true
        : featureDefault(settings, module.id, feature.id),
    })),
  );
}

/**
 * Writes the explicit feature rows a new tenant needs so its feature choices
 * are fixed at creation. A later platform default change never rewrites them.
 */
export async function seedTenantFeatureDefaults(
  admin: SupabaseClient,
  tenantId: string,
  actorId: string,
): Promise<Result<null>> {
  const settings = await readPlatformSettings(admin);
  if (!settings.ok) return settings;

  const now = new Date().toISOString();
  const rows = tenantFeatureDefaults(settings.data).map((feature) => ({
    tenant_id: tenantId,
    module_id: feature.module_id,
    feature_id: feature.feature_id,
    enabled: feature.enabled,
    enabled_at: feature.enabled ? now : null,
    enabled_by: feature.enabled ? actorId : null,
    updated_at: now,
  }));
  if (rows.length === 0) return { ok: true, data: null };

  return query<null>(async () => {
    const { error } = await admin
      .from("tenant_module_features")
      .upsert(rows, { onConflict: "tenant_id,module_id,feature_id" });
    return { data: null, error };
  });
}

export function featureOwnedByRoute(
  moduleId: string,
  featureId: string,
): ModuleFeature | undefined {
  return getModuleFeature(moduleId, featureId);
}
