import "server-only";

import { notFound } from "next/navigation";
import type { ModuleId } from "@/lib/modules";
import { getEnabledModuleIds } from "./session";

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
