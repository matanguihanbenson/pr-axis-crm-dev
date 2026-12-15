import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  PLAN_FEATURE_KEYS,
  PLAN_LIMIT_KEYS,
  PLAN_ORDER,
  checkFeature,
  checkLimit,
  isPlanCode,
  normalizeFeatureValue,
  normalizeLimitValue,
  planLimitLine,
  type FeatureCheck,
  type LimitCheck,
  type LimitOptions,
  type PlanCode,
  type PlanDefinition,
  type PlanFeatureKey,
  type PlanLimitKey,
  type PlanLimitLineModel,
  type PlanLimitState,
} from "@/lib/limits";
import { query, type Result } from "./result";

/**
 * Server side of the plan limits engine. Every count, ceiling and feature flag
 * comes from the plan_limits_state() SQL function, which checks that the caller
 * may read this business before returning anything. A missing setting or a
 * failed read refuses the action instead of allowing it.
 */

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function count(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

function normalizeDefinition(raw: unknown): PlanDefinition {
  const source = record(raw);
  const limitsRaw = record(source.limits);
  const featuresRaw = record(source.features);
  const limits = {} as Record<PlanLimitKey, PlanDefinition["limits"][PlanLimitKey]>;
  const features = {} as Record<PlanFeatureKey, PlanDefinition["features"][PlanFeatureKey]>;
  for (const key of PLAN_LIMIT_KEYS) limits[key] = normalizeLimitValue(limitsRaw[key]);
  for (const key of PLAN_FEATURE_KEYS) features[key] = normalizeFeatureValue(featuresRaw[key]);
  return { limits, features };
}

function normalizeState(raw: unknown): PlanLimitState {
  const source = record(raw);
  const planRaw = typeof source.plan === "string" ? source.plan : "";
  if (!isPlanCode(planRaw)) throw new Error("unknown plan code");
  const plansRaw = record(source.plans);
  const plans = {} as Record<PlanCode, PlanDefinition>;
  for (const code of PLAN_ORDER) plans[code] = normalizeDefinition(plansRaw[code]);
  const current = plans[planRaw];
  if (!current) throw new Error("missing current plan definition");

  const usageRaw = record(source.usage);
  const customRaw = record(usageRaw.custom_fields);
  const usage: PlanLimitState["usage"] = {
    businesses: count(usageRaw.businesses),
    business_slots: count(usageRaw.business_slots),
    staff_seats: count(usageRaw.staff_seats),
    contacts: count(usageRaw.contacts),
    invoices_month: count(usageRaw.invoices_month),
    find_searches_day: count(usageRaw.find_searches_day),
    custom_fields: {
      person: count(customRaw.person),
      deal: count(customRaw.deal),
      company: count(customRaw.company),
    },
    files_bytes: count(usageRaw.files_bytes),
    emails_month: count(usageRaw.emails_month),
  };

  return {
    plan: planRaw,
    limits: current.limits,
    features: current.features,
    plans,
    usage,
  };
}

/** Read the plan, ceilings, feature flags and real usage for one business. */
export async function readPlanLimitState(
  supabase: SupabaseClient,
  tenantId: string,
  options: { day?: string } = {},
): Promise<Result<PlanLimitState>> {
  const result = await query<Record<string, unknown>>(() =>
    supabase.rpc("plan_limits_state", {
      p_tenant_id: tenantId,
      p_day: options.day ?? null,
    }),
  );
  if (!result.ok) return result;
  try {
    return { ok: true, data: normalizeState(result.data) };
  } catch (cause) {
    return {
      ok: false,
      error: new AppError("CRM_CONFIG_MISSING", {
        detail: {
          stage: "plan-limits",
          thrown: cause instanceof Error ? cause.message : "invalid state",
        },
        cause,
      }),
    };
  }
}

/** Detailed answer for a count gate: limit, used, allowed, plain refusal. */
export async function checkTenantLimit(
  supabase: SupabaseClient,
  tenantId: string,
  key: PlanLimitKey,
  options: LimitOptions = {},
): Promise<Result<LimitCheck>> {
  const state = await readPlanLimitState(supabase, tenantId, { day: options.day });
  if (!state.ok) return state;
  return { ok: true, data: checkLimit(state.data, key, options) };
}

/**
 * One-line refuser for a count gate. Returns null when the add may happen, or
 * one plain sentence naming the count and the plan that fixes it. A failed
 * check returns a refusal too, so a broken read never lets an add through.
 */
export async function planLimitRefusal(
  supabase: SupabaseClient,
  tenantId: string,
  key: PlanLimitKey,
  options: LimitOptions = {},
): Promise<string | null> {
  const checked = await checkTenantLimit(supabase, tenantId, key, options);
  if (!checked.ok) return "The plan limit could not be checked. Nothing was added. Try again.";
  return checked.data.allowed ? null : checked.data.refusal;
}

/** Detail for the shared 80% or full line, or null when no line is due. */
export async function readPlanLimitLine(
  supabase: SupabaseClient,
  tenantId: string,
  key: PlanLimitKey,
  options: LimitOptions = {},
): Promise<PlanLimitLineModel | null> {
  const state = await readPlanLimitState(supabase, tenantId, { day: options.day });
  if (!state.ok) return null;
  return planLimitLine(state.data, key, options);
}

/** Detailed answer for a feature gate. */
export async function checkTenantFeature(
  supabase: SupabaseClient,
  tenantId: string,
  feature: PlanFeatureKey,
): Promise<Result<FeatureCheck>> {
  const state = await readPlanLimitState(supabase, tenantId);
  if (!state.ok) return state;
  return { ok: true, data: checkFeature(state.data, feature) };
}

/**
 * One-line refuser for a feature gate. Returns null when allowed, or one plain
 * sentence naming the plan that fixes it. A failed check refuses.
 */
export async function planFeatureRefusal(
  supabase: SupabaseClient,
  tenantId: string,
  feature: PlanFeatureKey,
): Promise<string | null> {
  const checked = await checkTenantFeature(supabase, tenantId, feature);
  if (!checked.ok) return "The plan feature could not be checked. Nothing changed. Try again.";
  return checked.data.allowed ? null : checked.data.refusal;
}

/** For showing or hiding a control. Fail closed on a broken read. */
export async function hasPlanFeature(
  supabase: SupabaseClient,
  tenantId: string,
  feature: PlanFeatureKey,
): Promise<boolean> {
  const checked = await checkTenantFeature(supabase, tenantId, feature);
  return checked.ok && checked.data.allowed;
}
