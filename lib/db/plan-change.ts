import "server-only";

import { planActivityLabel } from "@/lib/activity";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TenantPlan } from "@/lib/db/types";
import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";
import {
  addOneMonthWords,
  dayMonthWords,
  paymentMoneyWords,
  paymentPlanChangeCopy,
  planRank,
  type PaymentCurrency,
  type PaymentPlanChangePreview,
} from "@/lib/payments/plan-change";
import { readPolarSubscription } from "@/lib/payments/polar";
import { readPaymentCatalog } from "@/lib/payments/prices";
import type { PaymentProviderId } from "@/lib/payments/types";
import { PLAN_LABEL } from "@/lib/plans";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { AUTOMATIC_ACTOR, recordActivity } from "./activity";
import { query, type Result } from "./result";
import { changeTenantPlan } from "./tenant-plan";

const PLANS: TenantPlan[] = ["starter", "crm_system", "full_automate"];

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function addOneMonthIso(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return new Date(Date.now() + 30 * 86_400_000).toISOString();
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return next.toISOString();
}

async function readTenantPeriod(admin: SupabaseClient, tenantId: string) {
  // Service role read of the tenant's plan and paid-period end for the payment plan-change preview and settlement.
  const tenant = await query<{
    plan: TenantPlan;
    plan_period_end: string | null;
    timezone: string | null;
    polar_subscription_id: string | null;
  } | null>(() =>
    admin
      .from("tenants")
      .select("plan, plan_period_end, timezone, polar_subscription_id")
      .eq("id", tenantId)
      .maybeSingle<{
        plan: TenantPlan;
        plan_period_end: string | null;
        timezone: string | null;
        polar_subscription_id: string | null;
      }>(),
    "CRM_TENANT_NOT_FOUND",
  );
  if (!tenant.ok) return tenant;
  if (!tenant.data) return { ok: false as const, error: new AppError("CRM_TENANT_NOT_FOUND") };

  let periodEnd = tenant.data.plan_period_end;
  if (!periodEnd && tenant.data.plan !== "starter") {
    // Service role read of the latest paid plan order to find the end of the paid month when the tenant row has none.
    const latest = await query<{ paid_at: string | null } | null>(() =>
      admin
        .from("payment_orders")
        .select("paid_at")
        .eq("tenant_id", tenantId)
        .eq("status", "paid")
        .eq("kind", "plan_upgrade")
        .order("paid_at", { ascending: false })
        .limit(1)
        .maybeSingle<{ paid_at: string | null }>(),
    );
    if (latest.ok && latest.data?.paid_at) periodEnd = addOneMonthIso(latest.data.paid_at);
  }
  // Polar holds the paid-period end and the change it will bill, so its answer
  // wins over a date this app counted out from an old order.
  let livePeriodEnd: string | null = null;
  let livePendingAt: string | null = null;
  if (tenant.data.polar_subscription_id) {
    const live = await readPolarSubscription(tenant.data.polar_subscription_id);
    if (live.ok) {
      livePeriodEnd = live.data.currentPeriodEnd;
      livePendingAt = live.data.pendingUpdate?.appliesAt ?? null;
    }
  }

  return {
    ok: true as const,
    data: {
      plan: tenant.data.plan,
      planPeriodEnd: livePeriodEnd ?? periodEnd,
      livePendingAt,
      timezone: tenant.data.timezone ?? "Asia/Manila",
    },
  };
}

export async function readPaymentPlanChangePreview(input: {
  tenantId: string;
  targetPlan: string;
  provider?: PaymentProviderId;
}): Promise<Result<PaymentPlanChangePreview>> {
  try {
    const admin = getAdminSupabase();
    if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };
    const targetPlan = input.targetPlan.trim() as TenantPlan;
    if (!PLANS.includes(targetPlan)) {
      return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "invalid_plan" } }) };
    }

    const tenant = await readTenantPeriod(admin, input.tenantId);
    if (!tenant.ok) return tenant;
    const currentPlan = tenant.data.plan;
    if (planRank(targetPlan) === planRank(currentPlan)) {
      return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "same_plan" } }) };
    }
    const direction = planRank(targetPlan) > planRank(currentPlan) ? "up" : "down";
    if (direction === "up" && targetPlan === "starter") {
      return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "not_upgrade" } }) };
    }

    const provider = input.provider ?? "polar";
    const catalog = await readPaymentCatalog();
    const priceCents =
      provider === "polar" ? catalog.plans[targetPlan].priceCents : catalog.plans[targetPlan].pricePhpCentavos;
    if (direction === "up" && (priceCents === null || priceCents <= 0)) {
      const key = provider === "polar" ? `plan_price_${targetPlan}` : `plan_price_${targetPlan}_php`;
      return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "price_missing", key } }) };
    }
    if (direction === "down" && targetPlan !== "starter" && (priceCents === null || priceCents <= 0)) {
      const key = provider === "polar" ? `plan_price_${targetPlan}` : `plan_price_${targetPlan}_php`;
      return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "price_missing", key } }) };
    }

    const currency: PaymentCurrency = provider === "polar" ? "USD" : "PHP";
    const now = new Date();
    const timeZone = tenant.data.timezone;
    const knownEnd =
      tenant.data.planPeriodEnd &&
      new Date(tenant.data.planPeriodEnd).getTime() > now.getTime()
        ? tenant.data.planPeriodEnd
        : null;
    // An upgrade keeps the cycle Polar already bills, and a downgrade lands on
    // the renewal, so both dates come from Polar. When Polar cannot be read the
    // date stays unknown and the sentence says so instead of guessing a month.
    const nextBillIso = provider === "polar" ? (tenant.data.livePendingAt ?? knownEnd) : knownEnd;
    const periodEndWords = nextBillIso ? dayMonthWords(nextBillIso, timeZone) : null;
    const periodEndIso = nextBillIso ?? now.toISOString();

    const currentLabel = PLAN_LABEL[currentPlan];
    const targetLabel = PLAN_LABEL[targetPlan];
    const amountCents = priceCents ?? 0;
    const nextAmountCents = targetPlan === "starter" ? 0 : (priceCents ?? 0);
    const amountWords = paymentMoneyWords(amountCents, currency);
    const nextAmountWords = paymentMoneyWords(nextAmountCents, currency);
    const confirmation = paymentPlanChangeCopy({
      direction,
      currentLabel,
      targetLabel,
      amountWords,
      nextAmountWords,
      periodEndWords,
    });

    return {
      ok: true,
      data: {
        direction,
        currentPlan,
        targetPlan,
        currentLabel,
        targetLabel,
        amountCents,
        amountWords,
        currency,
        nextAmountCents,
        nextAmountWords,
        effectiveDateIso: direction === "up" ? now.toISOString() : periodEndIso,
        periodEndIso,
        periodEndWords,
        confirmation,
      },
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

export async function schedulePaymentPlanDowngrade(
  admin: SupabaseClient,
  input: { tenantId: string; plan: string },
): Promise<
  Result<{
    fromPlan: string;
    toPlan: string;
    effectiveAt: string;
    periodEnd: string;
  }>
> {
  try {
    const { data, error } = await admin.rpc("schedule_plan_downgrade", {
      p_tenant_id: input.tenantId,
      p_plan: input.plan,
    });
    if (error) {
      return {
        ok: false,
        error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }),
      };
    }
    const row = record(data);
    if (row.ok !== true) {
      return {
        ok: false,
        error: new AppError("CRM_VALIDATION_FAILED", {
          detail: { reason: typeof row.reason === "string" ? row.reason : "refused" },
        }),
      };
    }
    return {
      ok: true,
      data: {
        fromPlan: String(row.from_plan ?? ""),
        toPlan: String(row.to_plan ?? input.plan),
        effectiveAt: String(row.effective_at ?? ""),
        periodEnd: String(row.period_end ?? row.effective_at ?? ""),
      },
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

/**
 * Apply one scheduled downgrade once its paid-period end has passed. This runs
 * on the next signed-in request and uses the same plan-change path as an admin
 * change, so module access and read-only businesses follow the lower plan.
 */
export async function settleScheduledPlan(
  tenantId: string,
  known?: {
    plan: string;
    scheduled_plan?: string | null;
    scheduled_plan_at?: string | null;
  },
): Promise<Result<{ changed: boolean; plan: string }>> {
  try {
    const admin = getAdminSupabase();
    if (!admin) return { ok: true, data: { changed: false, plan: "" } };

    let data: { plan: string; scheduled_plan: string | null; scheduled_plan_at: string | null } | null;
    if (known) {
      // The session already read this row; skip the second read on every request.
      data = {
        plan: known.plan,
        scheduled_plan: known.scheduled_plan ?? null,
        scheduled_plan_at: known.scheduled_plan_at ?? null,
      };
    } else {
      // Service role read of the tenant's scheduled downgrade date for settlement on sign-in.
      const read = await admin
        .from("tenants")
        .select("plan, scheduled_plan, scheduled_plan_at")
        .eq("id", tenantId)
        .maybeSingle<{ plan: string; scheduled_plan: string | null; scheduled_plan_at: string | null }>();
      if (read.error) {
        return {
          ok: false,
          error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(read.error) }),
        };
      }
      data = read.data;
    }
    if (!data?.scheduled_plan) return { ok: true, data: { changed: false, plan: data?.plan ?? "" } };

    const dueAt = data.scheduled_plan_at ? new Date(data.scheduled_plan_at).getTime() : 0;
    if (!Number.isFinite(dueAt) || dueAt > Date.now()) {
      return { ok: true, data: { changed: false, plan: data.plan } };
    }
    if (planRank(data.scheduled_plan) >= planRank(data.plan)) {
      await admin
        .from("tenants")
        .update({ scheduled_plan: null, scheduled_plan_at: null, updated_at: new Date().toISOString() })
        .eq("id", tenantId);
      return { ok: true, data: { changed: false, plan: data.plan } };
    }

    const changed = await changeTenantPlan(tenantId, data.scheduled_plan as TenantPlan);
    if (!changed.ok) return changed;
    await recordActivity({
      tenantId,
      actor: AUTOMATIC_ACTOR,
      action: "plan.changed",
      targetType: "plan",
      targetLabel: planActivityLabel(data.scheduled_plan),
    });
    return { ok: true, data: { changed: true, plan: data.scheduled_plan } };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

/** Helper for the plan screen to show a scheduled downgrade date. */
export function readScheduledPlanName(value: unknown): string | null {
  const plan = textOrNull(value);
  return plan && PLANS.includes(plan as TenantPlan) ? plan : null;
}
