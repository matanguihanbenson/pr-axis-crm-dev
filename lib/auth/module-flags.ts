import { featureIsAlwaysOn, featureKey, getModuleFeature, MODULES } from "@/lib/modules";
import { MODULE_PRODUCT_CODES } from "@/lib/payments/module-store";
import { platformFeatureState, platformModuleState } from "@/lib/db/platform-modules";
import type { PlatformSettings } from "@/lib/db/platform-modules";

type Rows = {
  modules: Array<{ module_id: string; enabled: boolean }>;
  features: Array<{ module_id: string; feature_id: string; enabled: boolean }>;
  platform: PlatformSettings;
  entitlements: string[];
};

/**
 * The same answer the separate reads produce, from rows already in hand: a
 * module is on when the plan does not gate it, the platform switch is on, and
 * the tenant row (or its entitlement) says on.
 */
export function moduleIdsFromRows(rows: Rows): string[] {
  const stored = new Map(rows.modules.map((row) => [row.module_id, row.enabled === true]));
  const paidCodes: readonly string[] = MODULE_PRODUCT_CODES;
  const entitled = new Set(rows.entitlements);
  return MODULES.filter((module) => {
    if (!platformModuleState(rows.platform, module.id).platformEnabled) return false;
    if (module.alwaysOn) return true;
    return stored.get(module.id) === true || (paidCodes.includes(module.id) && entitled.has(module.id));
  }).map((module) => module.id);
}

/** Enabled feature keys in the module:feature form, platform switch first. */
export function featureKeysFromRows(rows: Rows): string[] {
  const enabledModules = new Set(moduleIdsFromRows(rows));
  const overrides = new Map(
    rows.features.map((row) => [featureKey(row.module_id, row.feature_id), row.enabled === true]),
  );

  const keys: string[] = [];
  for (const module of MODULES) {
    if (!enabledModules.has(module.id)) continue;
    for (const feature of module.features) {
      if (!getModuleFeature(module.id, feature.id)) continue;
      if (!platformFeatureState(rows.platform, module.id, feature.id).platformEnabled) continue;
      const enabled = featureIsAlwaysOn(module.id, feature.id)
        ? true
        : (overrides.get(featureKey(module.id, feature.id)) ?? feature.defaultEnabled);
      if (enabled) keys.push(featureKey(module.id, feature.id));
    }
  }
  return keys;
}
