import type { SupabaseClient } from "@supabase/supabase-js";
import type { TenantModuleRow } from "./types";
import { query, type Result } from "./result";

export async function listTenantModules(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<TenantModuleRow[]>> {
  return query<TenantModuleRow[]>(() =>
    supabase
      .from("tenant_modules")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("module_id", { ascending: true }),
  );
}

/**
 * Provisioning writes the whole registry at once, because the seed trigger
 * already created a row for every module and the admin's selection decides the
 * final state. The single-module path below stays for the tenant page.
 */
export async function setTenantModulesEnabled(
  supabase: SupabaseClient,
  tenantId: string,
  states: Array<{ moduleId: string; enabled: boolean }>,
  actorId: string,
): Promise<Result<TenantModuleRow[]>> {
  const now = new Date().toISOString();
  return query<TenantModuleRow[]>(() =>
    supabase
      .from("tenant_modules")
      .upsert(
        states.map((state) => ({
          tenant_id: tenantId,
          module_id: state.moduleId,
          enabled: state.enabled,
          enabled_at: state.enabled ? now : null,
          enabled_by: state.enabled ? actorId : null,
          updated_at: now,
        })),
        { onConflict: "tenant_id,module_id" },
      )
      .select("*")
      .returns<TenantModuleRow[]>(),
  );
}

/** Enable or disable one module for one tenant. Admin only, audited. */
export async function setTenantModuleEnabled(
  supabase: SupabaseClient,
  tenantId: string,
  moduleId: string,
  enabled: boolean,
  actorId: string,
): Promise<Result<TenantModuleRow>> {
  return query<TenantModuleRow>(() =>
    supabase
      .from("tenant_modules")
      .upsert(
        {
          tenant_id: tenantId,
          module_id: moduleId,
          enabled,
          enabled_at: enabled ? new Date().toISOString() : null,
          enabled_by: enabled ? actorId : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "tenant_id,module_id" },
      )
      .select("*")
      .single<TenantModuleRow>(),
  );
}
