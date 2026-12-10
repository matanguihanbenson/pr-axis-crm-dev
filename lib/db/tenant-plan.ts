import "server-only";

import { AppError } from "@/lib/errors";
import { MODULES, planModuleIds } from "@/lib/modules";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";
import type { TenantPlan } from "./types";


/** Template application is recorded so reapproval preserves the client's later module choices. */
export async function enablePlanModules(
  admin: SupabaseClient,
  tenantId: string,
  actorId: string,
): Promise<Result<string[]>> {
  const selected = await query<{data: {template?:string}} | null>(() => admin
    .from("onboarding_progress").select("data").eq("tenant_id",tenantId).eq("step","business").maybeSingle());
  if (!selected.ok) return selected;
  const marker = await query<{appointment_template_applied_at:string|null}>(() => admin
    .from("tenants").select("appointment_template_applied_at").eq("id",tenantId).single());
  if (!marker.ok) return marker;
  if (selected.data?.data.template === "appointment" || marker.data.appointment_template_applied_at) {
    const applied = await query<null>(() => admin.rpc("apply_appointment_template", {p_tenant_id:tenantId}));
    if (!applied.ok) return applied;
    return {ok:true,data:["core_crm","appointment","booking_page"]};
  }
  const target = new Set<string>(planModuleIds());
  const now = new Date().toISOString();
  const rows = MODULES.filter((module) => target.has(module.id)).map((module) => ({
    tenant_id: tenantId,
    module_id: module.id,
    enabled: true,
    enabled_at: now,
    enabled_by: actorId,
  }));

  const saved = await query<null>(async () => {
    const { error } = await admin
      .from("tenant_modules")
      .upsert(rows, { onConflict: "tenant_id,module_id" });
    return { data: null, error };
  });
  if (!saved.ok) return saved;

  return { ok: true, data: rows.map((row) => row.module_id) };
}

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
