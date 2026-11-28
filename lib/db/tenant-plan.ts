import "server-only";

import { AppError } from "@/lib/errors";
import { MODULES, planModuleIds } from "@/lib/modules";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";
import type { TenantPlan } from "./types";


export async function changeTenantPlan(
  tenantId: string,
  plan: TenantPlan,
): Promise<Result<{ from: TenantPlan; enabled: string[]; disabled: string[] }>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const current = await query<{ plan: TenantPlan } | null>(
    () => admin.from("tenants").select("plan").eq("id", tenantId).maybeSingle<{ plan: TenantPlan }>(),
    "CRM_TENANT_NOT_FOUND",
  );
  if (!current.ok) return current;
  if (!current.data) return { ok: false, error: new AppError("CRM_TENANT_NOT_FOUND") };

  const rows = await query<Array<{ module_id: string; enabled: boolean }>>(
    () =>
      admin
        .from("tenant_modules")
        .select("module_id, enabled")
        .eq("tenant_id", tenantId),
    "CRM_VALIDATION_FAILED",
  );
  if (!rows.ok) return rows;

  const target = new Set<string>(planModuleIds());
  const enabledNow = new Set(rows.data.filter((row) => row.enabled).map((row) => row.module_id));
  const enabled = [...target].filter((id) => !enabledNow.has(id));
  const disabled = [...enabledNow].filter((id) => !target.has(id));

  const updated = await query<null>(async () => {
    const { error } = await admin
      .from("tenants")
      .update({ plan, updated_at: new Date().toISOString() })
      .eq("id", tenantId);
    return { data: null, error };
  });
  if (!updated.ok) return updated;

  const upserts = MODULES.map((module) => ({
    tenant_id: tenantId,
    module_id: module.id,
    enabled: target.has(module.id) || module.alwaysOn,
    enabled_at: target.has(module.id) || module.alwaysOn ? new Date().toISOString() : null,
  }));
  const saved = await query<null>(async () => {
    const { error } = await admin
      .from("tenant_modules")
      .upsert(upserts, { onConflict: "tenant_id,module_id" });
    return { data: null, error };
  });
  if (!saved.ok) return saved;

  return { ok: true, data: { from: current.data.plan, enabled, disabled } };
}
