import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

/** The module row that holds the core CRM settings a business keeps for itself. */
export const CORE_MODULE_ID = "core_crm";

export async function readModuleConfig(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<Record<string, unknown>>> {
  const row = await query<{ config: unknown } | null>(() =>
    client
      .from("tenant_modules")
      .select("config")
      .eq("tenant_id", tenantId)
      .eq("module_id", CORE_MODULE_ID)
      .maybeSingle<{ config: unknown }>(),
  );
  if (!row.ok) return row;
  const config = row.data?.config;
  return {
    ok: true,
    data: config && typeof config === "object" ? (config as Record<string, unknown>) : {},
  };
}

/** Writes one config key and keeps every other key in the row. */
export async function writeModuleConfig(
  admin: SupabaseClient,
  tenantId: string,
  key: string,
  value: unknown,
): Promise<Result<Record<string, unknown>>> {
  const config = await readModuleConfig(admin, tenantId);
  if (!config.ok) return config;
  const next = { ...config.data, [key]: value };
  const written = await query<null>(() =>
    admin
      .from("tenant_modules")
      .update({ config: next })
      .eq("tenant_id", tenantId)
      .eq("module_id", CORE_MODULE_ID)
      .select("module_id")
      .then((result) => ({ data: null, error: result.error })),
  );
  if (!written.ok) return written;
  return { ok: true, data: next };
}
