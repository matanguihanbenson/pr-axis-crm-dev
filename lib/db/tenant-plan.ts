import "server-only";

import { AppError } from "@/lib/errors";
import { MODULES, planModuleIds } from "@/lib/modules";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { downgradeConfirmationLine, type PlanChangeImpact } from "@/lib/plan-change";
import { planRank } from "@/lib/payments/plan-change";
import { readPolarSubscription, uncancelPolarSubscription } from "@/lib/payments/polar";
import { logHealthEvent } from "@/lib/errors/log";
import { PLAN_LABEL } from "@/lib/plans";
import { AUTOMATIC_ACTOR, recordActivity } from "./activity";
import { query, type Result } from "./result";
import type { TenantPlan } from "./types";

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function integer(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
}

export type PlanChangePreview = PlanChangeImpact & { confirmation: string };

export async function previewTenantPlanChange(
  tenantId: string,
  plan: TenantPlan,
): Promise<Result<PlanChangePreview>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const impact = await query<Record<string, unknown>>(() =>
    admin.rpc("plan_change_impact", { p_tenant_id: tenantId, p_new_plan: plan }),
  );
  if (!impact.ok) return impact;
  const row = record(impact.data);
  if (row.ok !== true) {
    return { ok: false, error: new AppError("CRM_TENANT_NOT_FOUND") };
  }
  const businessCount = integer(row.business_count);
  const readOnlyCount = integer(row.read_only_count);
  const seatsOver = integer(row.seats_over);
  return {
    ok: true,
    data: {
      tenantId,
      ownerId: typeof row.owner_id === "string" ? row.owner_id : null,
      currentPlan: String(row.current_plan ?? ""),
      newPlan: String(row.new_plan ?? plan),
      downgrade: row.downgrade === true,
      businessCount,
      openSlots: integer(row.open_slots),
      newLimit: integer(row.new_limit),
      allowance: integer(row.allowance),
      readOnlyCount,
      seatsUsed: integer(row.seats_used),
      seatsOver,
      confirmation: downgradeConfirmationLine({
        planLabel: PLAN_LABEL[plan],
        businessCount,
        readOnlyCount,
        seatsOver,
      }),
    },
  };
}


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
): Promise<
  Result<{
    from: TenantPlan;
    enabled: string[];
    disabled: string[];
    ownerId: string | null;
    businessCount: number;
    readOnlyCount: number;
    seatsOver: number;
    downgraded: boolean;
    confirmation: string;
  }>
> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const current = await query<{ plan: TenantPlan } | null>(
    () => admin.from("tenants").select("plan").eq("id", tenantId).maybeSingle<{ plan: TenantPlan }>(),
    "CRM_TENANT_NOT_FOUND",
  );
  if (!current.ok) return current;
  if (!current.data) return { ok: false, error: new AppError("CRM_TENANT_NOT_FOUND") };

  const preview = await previewTenantPlanChange(tenantId, plan);
  if (!preview.ok) return preview;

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

  // A downgrade moves the whole owner account down together, so every
  // business owned by the same login gets the new plan before access is
  // reconciled. Other plans stay untouched on an upgrade.
  let planTenantIds = [tenantId];
  if (preview.data.downgrade && preview.data.ownerId) {
    // Service role read of the account owner's memberships, so a downgrade moves every owned business down together.
    const owned = await query<Array<{ tenant_id: string }>>(() =>
      admin
        .from("tenant_members")
        .select("tenant_id")
        .eq("user_id", preview.data.ownerId)
        .eq("role", "client_admin"),
    );
    if (!owned.ok) return owned;
    const ids = owned.data.map((row) => row.tenant_id).filter(Boolean);
    if (ids.length > 0) planTenantIds = ids;
  }

  const updated = await query<null>(async () => {
    const { error } = await admin
      .from("tenants")
      .update({
        plan,
        updated_at: new Date().toISOString(),
        scheduled_plan: null,
        scheduled_plan_at: null,
        ...(plan === "starter" ? { plan_period_end: null } : {}),
      })
      .in("id", planTenantIds);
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

  let readOnlyCount = 0;
  if (preview.data.ownerId) {
    const reconciled = await query<Record<string, unknown>>(() =>
      admin.rpc("reconcile_owner_business_access", {
        p_owner: preview.data.ownerId,
        p_plan: plan,
      }),
    );
    if (!reconciled.ok) return reconciled;
    readOnlyCount = integer(record(reconciled.data).read_only_count);
  }

  return {
    ok: true,
    data: {
      from: current.data.plan,
      enabled,
      disabled,
      ownerId: preview.data.ownerId,
      businessCount: preview.data.businessCount,
      readOnlyCount,
      seatsOver: preview.data.seatsOver,
      downgraded: preview.data.downgrade,
      confirmation: preview.data.confirmation,
    },
  };
}

/**
 * After a paid upgrade, remove the old ending: un-cancel the Polar subscription
 * and clear a lower scheduled plan. The upgrade itself never fails here; when
 * Polar refuses, the row keeps the real cancel and the caller says so plainly.
 */
export async function settleUpgradeEnding(
  admin: SupabaseClient,
  input: { tenantId: string; plan: string },
): Promise<{ ok: boolean; endingKept: boolean }> {
  const row = await query<{
    scheduled_plan: string | null;
    polar_subscription_id: string | null;
  } | null>(() =>
    admin
      .from("tenants")
      .select("scheduled_plan, polar_subscription_id")
      .eq("id", input.tenantId)
      .maybeSingle<{ scheduled_plan: string | null; polar_subscription_id: string | null }>(),
  );
  if (!row.ok || !row.data) return { ok: false, endingKept: true };

  let changed = false;
  let endingKept = false;

  // Try Polar first. When the uncancel fails, Polar still ends the subscription,
  // so the row must keep its scheduled move rather than deny the real ending.
  if (row.data.polar_subscription_id) {
    const live = await readPolarSubscription(row.data.polar_subscription_id);
    if (live.ok && live.data.cancelAtPeriodEnd) {
      const keptPeriodEnd = live.data.currentPeriodEnd;
      const kept = await uncancelPolarSubscription(row.data.polar_subscription_id);
      if (!kept.ok) {
        endingKept = true;
        await logHealthEvent(
          admin,
          new AppError("CRM_PAYMENT_START_FAILED", {
            detail: {
              reason: "polar_uncancel_failed",
              status: kept.status,
              subscriptionId: row.data.polar_subscription_id,
            },
            module: "payments",
          }),
          { tenantId: input.tenantId, module: "payments" },
        );
        // The cancel is real at Polar, so the row says so until it can be removed.
        await admin
          .from("tenants")
          .update({
            scheduled_plan: "starter",
            scheduled_plan_at: keptPeriodEnd,
            ...(keptPeriodEnd ? { plan_period_end: keptPeriodEnd } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq("id", input.tenantId);
        return { ok: true, endingKept };
      }
      changed = true;
      if (kept.data.currentPeriodEnd) {
        await admin
          .from("tenants")
          .update({
            plan_period_end: kept.data.currentPeriodEnd,
            updated_at: new Date().toISOString(),
          })
          .eq("id", input.tenantId);
      }
    }
  }

  if (
    row.data.scheduled_plan &&
    planRank(input.plan) > planRank(row.data.scheduled_plan)
  ) {
    const cleared = await admin
      .from("tenants")
      .update({
        scheduled_plan: null,
        scheduled_plan_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.tenantId);
    if (cleared.error) return { ok: false, endingKept: true };
    changed = true;
  }

  if (changed) {
    await recordActivity({
      tenantId: input.tenantId,
      actor: AUTOMATIC_ACTOR,
      action: "plan.changed",
      targetType: "plan",
      targetLabel: PLAN_LABEL[input.plan as keyof typeof PLAN_LABEL] ?? input.plan,
    });
  }

  return { ok: true, endingKept };
}
