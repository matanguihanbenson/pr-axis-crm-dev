import "server-only";

import { notFound } from "next/navigation";
import { featureKey, getModuleFeature, type ModuleId } from "@/lib/modules";
import { getEnabledFeatureKeys, getEnabledModuleIds } from "./session";

/**
 * A module that is off is invisible, including its routes. Every module page
 * calls this before reading data, so a typed URL cannot reach a disabled module.
 */
export async function requireModuleEnabled(
  tenantId: string,
  moduleId: ModuleId,
): Promise<void> {
  const enabled = await getEnabledModuleIds(tenantId);
  if (!enabled.includes(moduleId)) notFound();
}

/**
 * A feature that is off is invisible, including its route. A module off beats a
 * feature on, and a platform switch off beats both.
 */
export async function requireFeatureEnabled(
  tenantId: string,
  moduleId: ModuleId,
  featureId: string,
): Promise<void> {
  if (!getModuleFeature(moduleId, featureId)) notFound();
  const enabled = await getEnabledFeatureKeys(tenantId);
  if (!enabled.includes(featureKey(moduleId, featureId))) notFound();
}
