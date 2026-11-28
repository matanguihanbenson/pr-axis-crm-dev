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

  type ModuleState = {
    module_id: string;
    enabled: boolean;
    enabled_at: string | null;
    enabled_by: string | null;
  };
  const rows = await query<ModuleState[]>(
    () =>
      admin
        .from("tenant_modules")
        .select("module_id, enabled, enabled_at, enabled_by")
        .eq("tenant_id", tenantId),
    "CRM_VALIDATION_FAILED",
  );
  if (!rows.ok) return rows;

  // A plan change turns its own modules on and never switches off an add-on
  // the admin enabled by hand, which is not part of any plan.
  const previousPlan = new Set<string>(planModuleIds());
  const enabledNow = new Set(rows.data.filter((row) => row.enabled).map((row) => row.module_id));
  const individuallyEnabled = new Set([...enabledNow].filter((id) => !previousPlan.has(id)));
  const target = new Set<string>([...planModuleIds(), ...individuallyEnabled]);
  const enabled = [...target].filter((id) => !enabledNow.has(id));
  const disabled = [...enabledNow].filter((id) => !target.has(id));
  const prior = new Map(rows.data.map((row) => [row.module_id, row]));

  const updated = await query<null>(async () => {
    const { error } = await admin
      .from("tenants")
      .update({ plan, updated_at: new Date().toISOString() })
      .eq("id", tenantId);
    return { data: null, error };
  });
  if (!updated.ok) return updated;

  const upserts = MODULES.map((module) => {
    const on = target.has(module.id) || module.alwaysOn;
    const kept = individuallyEnabled.has(module.id) ? prior.get(module.id) : undefined;
    return {
      tenant_id: tenantId,
      module_id: module.id,
      enabled: on,
      enabled_at: on ? (kept?.enabled_at ?? new Date().toISOString()) : null,
      enabled_by: on ? (kept?.enabled_by ?? null) : null,
    };
  });
  const saved = await query<null>(async () => {
    const { error } = await admin
      .from("tenant_modules")
      .upsert(upserts, { onConflict: "tenant_id,module_id" });
    return { data: null, error };
  });
  if (!saved.ok) return saved;

  return { ok: true, data: { from: current.data.plan, enabled, disabled } };
}
