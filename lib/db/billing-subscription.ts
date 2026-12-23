import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { AUTOMATIC_ACTOR, recordActivity } from "./activity";
import { fulfillPaymentOrder, startPaymentOrder } from "./payments";
import { schedulePaymentPlanDowngrade } from "./plan-change";
import { changeTenantPlan } from "./tenant-plan";
import {
  changePolarSubscription,
  cancelPolarSubscription,
  findPolarCustomerIdByExternalId,
  findPolarSubscriptionByCustomer,
  polarPlanProduct,
  readPolarSubscription,
} from "@/lib/payments/polar";
import { dayMonthWords, planRank } from "@/lib/payments/plan-change";
import { PLAN_LABEL } from "@/lib/plans";
import { query, type Result } from "./result";

export type TenantPolarIds = {
  plan: string;
  subscriptionId: string | null;
  customerId: string | null;
  periodEnd: string | null;
  timezone: string | null;
};

export type SubscriptionChange = {
  plan: "crm_system" | "full_automate";
  subscriptionId: string;
  periodEnd: string | null;
  amountCents: number | null;
  orderId: string | null;
  amountPending: boolean;
};

export type SubscriptionCancellation = {
  subscriptionId: string;
  periodEnd: string | null;
  effectiveAt: string | null;
};

type LiveSubscription = {
  subscriptionId: string;
  customerId: string | null;
  periodEnd: string | null;
};

function fail(reason: string): Result<never> {
  return {
    ok: false,
    error: new AppError("CRM_PAYMENT_START_FAILED", { detail: { reason } }),
  };
}

function configMissing(): Result<never> {
  return {
    ok: false,
    error: new AppError("CRM_CONFIG_MISSING", { detail: { reason: "polar" } }),
  };
}

/** The Polar ids this business holds, read with the service role. */
export async function readTenantPolarIds(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<TenantPolarIds>> {
  const row = await query<{
    plan: string;
    polar_subscription_id: string | null;
    polar_customer_id: string | null;
    plan_period_end: string | null;
    timezone: string | null;
  } | null>(() =>
    admin
      .from("tenants")
      .select("plan, polar_subscription_id, polar_customer_id, plan_period_end, timezone")
      .eq("id", tenantId)
      .maybeSingle<{
        plan: string;
        polar_subscription_id: string | null;
        polar_customer_id: string | null;
        plan_period_end: string | null;
        timezone: string | null;
      }>(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: false, error: new AppError("CRM_TENANT_NOT_FOUND") };
  return {
    ok: true,
    data: {
      plan: row.data.plan,
      subscriptionId: row.data.polar_subscription_id,
      customerId: row.data.polar_customer_id,
      periodEnd: row.data.plan_period_end,
      timezone: row.data.timezone,
    },
  };
}

/** Store a Polar id on the business. An empty value never overwrites a known one. */
export async function saveTenantPolarIds(
  admin: SupabaseClient,
  tenantId: string,
  input: { subscriptionId?: string | null; customerId?: string | null; periodEnd?: string | null },
): Promise<Result<null>> {
  const patch: Record<string, string> = { updated_at: new Date().toISOString() };
  if (input.subscriptionId) patch.polar_subscription_id = input.subscriptionId;
  if (input.customerId) patch.polar_customer_id = input.customerId;
  if (input.periodEnd) patch.plan_period_end = input.periodEnd;
  if (Object.keys(patch).length === 1) return { ok: true, data: null };

  const saved = await query<{ id: string }[]>(() =>
    admin.from("tenants").update(patch).eq("id", tenantId).select("id"),
  );
  if (!saved.ok) return saved;
  if (saved.data.length === 0) {
    return { ok: false, error: new AppError("CRM_TENANT_NOT_FOUND") };
  }
  return { ok: true, data: null };
}

async function findCustomerId(
  admin: SupabaseClient,
  tenantId: string,
  known: string | null,
  externalCustomerId: string | undefined,
): Promise<Result<string | null>> {
  if (known) return { ok: true, data: known };
  if (!externalCustomerId) return { ok: true, data: null };
  const customer = await findPolarCustomerIdByExternalId(externalCustomerId);
  if (!customer.ok) {
    if (customer.reason === "not_configured") return configMissing();
    return { ok: true, data: null };
  }
  if (customer.data) await saveTenantPolarIds(admin, tenantId, { customerId: customer.data });
  return { ok: true, data: customer.data };
}

/**
 * Find the business's live subscription. A stored id is read back from Polar;
 * when that id is dead, the customer is tried once. When only the customer is
 * known, the live subscription is looked up once and stored, so the next call
 * is a plain read.
 */
export async function resolveTenantSubscription(
  admin: SupabaseClient,
  tenantId: string,
  known?: TenantPolarIds,
  externalCustomerId?: string,
): Promise<Result<LiveSubscription | null>> {
  const ids: Result<TenantPolarIds> = known
    ? { ok: true, data: known }
    : await readTenantPolarIds(admin, tenantId);
  if (!ids.ok) return ids;

  if (ids.data.subscriptionId) {
    const live = await readPolarSubscription(ids.data.subscriptionId);
    if (live.ok) {
      return {
        ok: true,
        data: {
          subscriptionId: live.data.id,
          customerId: live.data.customerId ?? ids.data.customerId,
          periodEnd: live.data.currentPeriodEnd ?? ids.data.periodEnd,
        },
      };
    }
    if (live.reason === "not_configured") return configMissing();
    // A dead stored id is not trusted. The customer lookup below is the one fallback.
  }

  const customer = await findCustomerId(admin, tenantId, ids.data.customerId, externalCustomerId);
  if (!customer.ok) return customer;
  if (!customer.data) return { ok: true, data: null };

  const found = await findPolarSubscriptionByCustomer(customer.data);
  if (!found.ok) {
    if (found.reason === "not_configured") return configMissing();
    return { ok: true, data: null };
  }
  if (!found.data) return { ok: true, data: null };

  await saveTenantPolarIds(admin, tenantId, {
    subscriptionId: found.data.id,
    customerId: found.data.customerId ?? customer.data,
    periodEnd: found.data.currentPeriodEnd,
  });
  return {
    ok: true,
    data: {
      subscriptionId: found.data.id,
      customerId: found.data.customerId ?? customer.data,
      periodEnd: found.data.currentPeriodEnd,
    },
  };
}

async function recordChangedPlan(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    userId: string;
    plan: "crm_system" | "full_automate";
    amountCents: number;
    paymentId: string;
  },
): Promise<{ orderId: string | null; amountCents: number | null }> {
  const started = await startPaymentOrder(admin, {
    tenantId: input.tenantId,
    userId: input.userId,
    provider: "polar",
    kind: "plan_upgrade",
    plan: input.plan,
  });
  if (!started.ok) {
    await logHealthEvent(admin, started.error, { tenantId: input.tenantId, module: "payments" });
    await changeTenantPlan(input.tenantId, input.plan);
    return { orderId: null, amountCents: null };
  }

  const order = started.data.order;
  if (order.amountCents !== input.amountCents) {
    const patched = await admin
      .from("payment_orders")
      .update({ amount_cents: input.amountCents, updated_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("tenant_id", input.tenantId);
    if (patched.error) {
      await logHealthEvent(
        admin,
        new AppError("CRM_PAYMENT_START_FAILED", { detail: { reason: "order_amount_write" } }),
        { tenantId: input.tenantId, module: "payments" },
      );
      await changeTenantPlan(input.tenantId, input.plan);
      return { orderId: null, amountCents: null };
    }
  }

  const fulfilled = await fulfillPaymentOrder(admin, {
    orderId: order.id,
    amountCents: input.amountCents,
    currency: "USD",
    checkoutId: null,
    paymentId: input.paymentId,
  });
  if (!fulfilled.ok) {
    await logHealthEvent(admin, fulfilled.error, { tenantId: input.tenantId, module: "payments" });
    await changeTenantPlan(input.tenantId, input.plan);
    return { orderId: null, amountCents: null };
  }
  return { orderId: order.id, amountCents: input.amountCents };
}

/**
 * Move a paid business to a higher plan by changing its live Polar subscription.
 * The plan starts at once. The order records the amount Polar charged for the
 * days left, never the full price, so our history and Polar's charge agree. When
 * that amount cannot be read, no order is written and the caller says so.
 */
export async function changeTenantSubscription(
  admin: SupabaseClient,
  input: { tenantId: string; userId: string; plan: string },
): Promise<Result<SubscriptionChange>> {
  const plan =
    input.plan === "crm_system" || input.plan === "full_automate" ? input.plan : null;
  if (!plan) return fail("invalid_plan");

  const ids = await readTenantPolarIds(admin, input.tenantId);
  if (!ids.ok) return ids;
  if (planRank(plan) <= planRank(ids.data.plan)) return fail("not_upgrade");

  const live = await resolveTenantSubscription(admin, input.tenantId, ids.data, input.tenantId);
  if (!live.ok) return live;
  if (!live.data) return fail("no_subscription");

  const product = await polarPlanProduct(plan);
  if (!product.ok) {
    if (product.reason === "not_configured") return configMissing();
    return fail("polar_change_failed");
  }

  const changed = await changePolarSubscription({
    subscriptionId: live.data.subscriptionId,
    productId: product.data.id,
  });
  if (!changed.ok) {
    if (changed.reason === "not_configured") return configMissing();
    return fail("polar_change_failed");
  }

  const periodEnd = changed.data.currentPeriodEnd ?? live.data.periodEnd;
  await saveTenantPolarIds(admin, input.tenantId, {
    subscriptionId: changed.data.id,
    customerId: changed.data.customerId ?? live.data.customerId,
    periodEnd,
  });

  let amountCents = changed.data.chargeAmountCents;
  let orderId: string | null = null;
  let amountPending = false;

  if (amountCents === null) {
    // Polar moved the plan but named no amount. The plan moves here too, and
    // the order waits until the amount is known.
    amountPending = true;
    const moved = await changeTenantPlan(input.tenantId, plan);
    if (!moved.ok) return moved;
  } else {
    const recorded = await recordChangedPlan(admin, {
      tenantId: input.tenantId,
      userId: input.userId,
      plan,
      amountCents,
      paymentId: changed.data.chargeOrderId ?? changed.data.id,
    });
    orderId = recorded.orderId;
    if (recorded.orderId === null) {
      amountPending = true;
      amountCents = null;
    } else {
      amountCents = recorded.amountCents;
    }
  }

  return {
    ok: true,
    data: {
      plan,
      subscriptionId: changed.data.id,
      periodEnd,
      amountCents,
      orderId,
      amountPending,
    },
  };
}

/**
 * Cancel the live Polar subscription at the end of its paid month. Polar keeps
 * it live until that day. The shared scheduled move to Starter then runs on that
 * date, so access and modules follow the normal downgrade path.
 */
export async function cancelTenantSubscription(
  admin: SupabaseClient,
  input: { tenantId: string },
): Promise<Result<SubscriptionCancellation>> {
  const ids = await readTenantPolarIds(admin, input.tenantId);
  if (!ids.ok) return ids;
  if (ids.data.plan === "starter") return fail("no_subscription");

  const live = await resolveTenantSubscription(admin, input.tenantId, ids.data, input.tenantId);
  if (!live.ok) return live;
  if (!live.data) return fail("no_subscription");

  const canceled = await cancelPolarSubscription(live.data.subscriptionId);
  if (!canceled.ok) {
    if (canceled.reason === "not_configured") return configMissing();
    return fail("polar_cancel_failed");
  }

  const periodEnd = canceled.data.currentPeriodEnd ?? live.data.periodEnd;
  await saveTenantPolarIds(admin, input.tenantId, {
    subscriptionId: canceled.data.id,
    customerId: canceled.data.customerId ?? live.data.customerId,
    periodEnd,
  });

  const scheduled = await schedulePaymentPlanDowngrade(admin, {
    tenantId: input.tenantId,
    plan: "starter",
  });
  if (!scheduled.ok) {
    const reason = String(scheduled.error.detail.reason ?? "");
    // Already scheduled to Starter: the date is set and nothing else changes.
    if (reason !== "not_downgrade") return scheduled;
  }

  const dateWords = periodEnd
    ? dayMonthWords(periodEnd, ids.data.timezone ?? "Asia/Manila")
    : null;
  await recordActivity({
    tenantId: input.tenantId,
    actor: AUTOMATIC_ACTOR,
    action: "plan.changed",
    targetType: "plan",
    targetLabel: `${PLAN_LABEL.starter}${dateWords ? ` on ${dateWords}` : ""}`,
  });

  return {
    ok: true,
    data: {
      subscriptionId: canceled.data.id,
      periodEnd,
      effectiveAt: scheduled.ok ? scheduled.data.effectiveAt : periodEnd,
    },
  };
}
