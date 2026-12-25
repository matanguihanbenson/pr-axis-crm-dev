import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { AUTOMATIC_ACTOR, recordActivity } from "./activity";
import { fulfillPaymentOrder, startPaymentOrder } from "./payments";
import { schedulePaymentPlanDowngrade } from "./plan-change";
import { changeTenantPlan, settleUpgradeEnding } from "./tenant-plan";
import {
  changePolarSubscription,
  cancelPolarSubscription,
  clearPolarPendingUpdate,
  findPolarCustomerIdByExternalId,
  findPolarSubscriptionByCustomer,
  findPolarSubscriptionByExternalId,
  polarPlanProduct,
  readPolarSubscription,
  resolvePolarProduct,
  uncancelPolarSubscription,
} from "@/lib/payments/polar";
import type { PolarPendingUpdate } from "@/lib/payments/polar";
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
  /** True when an old cancel or schedule could not be removed at Polar. */
  endingKept: boolean;
};

export type SubscriptionCancellation = {
  subscriptionId: string;
  periodEnd: string | null;
  effectiveAt: string | null;
};

export type SubscriptionKept = {
  subscriptionId: string;
  plan: string;
  periodEnd: string | null;
};

type LiveSubscription = {
  subscriptionId: string;
  customerId: string | null;
  periodEnd: string | null;
  status: string | null;
  cancelAtPeriodEnd: boolean;
  /** The change Polar holds for the next cycle, which our row may not know about. */
  pendingUpdate: PolarPendingUpdate | null;
};

function fail(reason: string, status?: number | null): Result<never> {
  // A 403 is Polar saying the key's scopes are too narrow, not a broken plan
  // change, so it gets its own reason and one sentence the owner can act on.
  const code = status === 403 ? "polar_forbidden" : reason;
  return {
    ok: false,
    error: new AppError("CRM_PAYMENT_START_FAILED", {
      detail: status ? { reason: code, status } : { reason: code },
      message:
        "The Polar subscription could not be read or changed. Check POLAR_ACCESS_TOKEN scopes (subscriptions:read, subscriptions:write, customers:read) and the stored Polar ids.",
    }),
  };
}

/** One plain not-found answer, with the real reason kept in the health log. */
async function noSubscription(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<never>> {
  const failure = fail("no_subscription");
  if (!failure.ok) {
    await logHealthEvent(admin, failure.error, { tenantId, module: "payments" });
  }
  return failure;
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

/**
 * Store a subscription this business was found to own. A plan that Polar has
 * been billing but our row missed is raised here, so the screen and Polar agree.
 */
async function adoptSubscription(
  admin: SupabaseClient,
  tenantId: string,
  currentPlan: string,
  subscription: {
    id: string;
    customerId: string | null;
    productId: string | null;
    currentPeriodEnd: string | null;
    status: string | null;
    cancelAtPeriodEnd: boolean;
    pendingUpdate: PolarPendingUpdate | null;
  },
): Promise<Result<LiveSubscription>> {
  await saveTenantPolarIds(admin, tenantId, {
    subscriptionId: subscription.id,
    customerId: subscription.customerId,
    periodEnd: subscription.currentPeriodEnd,
  });

  const mapping = await resolvePolarProduct(subscription.productId);
  if (
    mapping?.kind === "plan_upgrade" &&
    planRank(mapping.plan) > planRank(currentPlan)
  ) {
    const moved = await changeTenantPlan(tenantId, mapping.plan);
    if (moved.ok) {
      await recordActivity({
        tenantId,
        actor: AUTOMATIC_ACTOR,
        action: "plan.changed",
        targetType: "plan",
        targetLabel: PLAN_LABEL[mapping.plan],
      });
    }
  }

  return {
    ok: true,
    data: {
      subscriptionId: subscription.id,
      customerId: subscription.customerId,
      periodEnd: subscription.currentPeriodEnd,
      status: subscription.status,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      pendingUpdate: subscription.pendingUpdate,
    },
  };
}

/**
 * Find the business's live subscription. A stored id is read back from Polar.
 * When that id is missing or dead, the Polar subscription list is matched on the
 * customer's exact external id, which is our tenant id. Nothing is matched by
 * email: two businesses can share one login, so email never names a business.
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
      if (live.data.status === "active" || live.data.status === "trialing") {
        // Keep the paid-period end, so a later downgrade or cancel lands on the
        // real renewal date and not in the middle of a paid month.
        await saveTenantPolarIds(admin, tenantId, {
          periodEnd: live.data.currentPeriodEnd ?? ids.data.periodEnd,
        });
        return {
          ok: true,
          data: {
            subscriptionId: live.data.id,
            customerId: live.data.customerId ?? ids.data.customerId,
            periodEnd: live.data.currentPeriodEnd ?? ids.data.periodEnd,
            status: live.data.status,
            cancelAtPeriodEnd: live.data.cancelAtPeriodEnd,
            pendingUpdate: live.data.pendingUpdate,
          },
        };
      }
      // A cancelled or expired id is history, not a live subscription.
    } else if (live.reason === "not_configured") {
      return configMissing();
    }
    // A dead stored id is not trusted. The lookups below are the fallback.
  }

  const byExternal = await findPolarSubscriptionByExternalId(externalCustomerId ?? tenantId, async (pages) => {
    await logHealthEvent(
      admin,
      new AppError("CRM_POLAR_SCAN_LIMIT", {
        detail: { pagesRead: pages, tenantId },
      }),
      { tenantId, module: "payments" },
    );
  });
  if (!byExternal.ok) {
    if (byExternal.reason === "not_configured") return configMissing();
  } else if (byExternal.data) {
    return adoptSubscription(admin, tenantId, ids.data.plan, byExternal.data);
  }

  let customerId = ids.data.customerId;
  if (!customerId && externalCustomerId) {
    const customer = await findPolarCustomerIdByExternalId(externalCustomerId);
    if (!customer.ok && customer.reason === "not_configured") return configMissing();
    if (customer.ok && customer.data) {
      customerId = customer.data;
      await saveTenantPolarIds(admin, tenantId, { customerId });
    }
  }
  if (!customerId) return { ok: true, data: null };

  const found = await findPolarSubscriptionByCustomer(customerId);
  if (!found.ok) {
    if (found.reason === "not_configured") return configMissing();
    return { ok: true, data: null };
  }
  if (!found.data) return { ok: true, data: null };
  return adoptSubscription(admin, tenantId, ids.data.plan, found.data);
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
 * days left, never the full price. When that amount cannot be read, no order is
 * written and the caller says so.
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

  const live = await resolveTenantSubscription(
    admin,
    input.tenantId,
    ids.data,
    input.tenantId,
  );
  if (!live.ok) return live;
  if (!live.data) return noSubscription(admin, input.tenantId);

  // Polar already holds this plan but our row was behind. Reflect it, charge
  // nothing, and do not send a second change for the same product.
  const current = await readPolarSubscription(live.data.subscriptionId);
  if (current.ok) {
    const mapping = await resolvePolarProduct(current.data.productId);
    if (mapping?.kind === "plan_upgrade" && mapping.plan === plan) {
      const moved = await changeTenantPlan(input.tenantId, plan);
      if (!moved.ok) return moved;
      await recordActivity({
        tenantId: input.tenantId,
        actor: AUTOMATIC_ACTOR,
        action: "plan.changed",
        targetType: "plan",
        targetLabel: PLAN_LABEL[plan],
      });
      return {
        ok: true,
        data: {
          plan,
          subscriptionId: live.data.subscriptionId,
          periodEnd: current.data.currentPeriodEnd ?? live.data.periodEnd,
          amountCents: 0,
          orderId: null,
          amountPending: false,
          endingKept: false,
        },
      };
    }
  }

  const product = await polarPlanProduct(plan);
  if (!product.ok) {
    if (product.reason === "not_configured") return configMissing();
    return fail("polar_change_failed", product.status);
  }

  const changed = await changePolarSubscription({
    subscriptionId: live.data.subscriptionId,
    productId: product.data.id,
  });
  if (!changed.ok) {
    if (changed.reason === "not_configured") return configMissing();
    if (changed.detail === "unknown_state") return fail("polar_change_unknown");
    return fail("polar_change_failed", changed.status);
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

  const settled = await settleUpgradeEnding(admin, { tenantId: input.tenantId, plan });

  return {
    ok: true,
    data: {
      plan,
      subscriptionId: changed.data.id,
      periodEnd,
      amountCents,
      orderId,
      amountPending,
      endingKept: settled.endingKept,
    },
  };
}

/**
 * The local half of a cancellation: store the live period end, schedule the
 * move to Starter, and write the activity row. Safe to run again after a
 * partial failure, because an existing Starter schedule is not an error.
 */
export async function applyCancellation(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    subscriptionId: string | null;
    customerId: string | null;
    periodEnd: string | null;
    timezone?: string | null;
  },
): Promise<Result<{ subscriptionId: string | null; periodEnd: string | null; effectiveAt: string | null }>> {
  await saveTenantPolarIds(admin, input.tenantId, {
    subscriptionId: input.subscriptionId,
    customerId: input.customerId,
    periodEnd: input.periodEnd,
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

  const plannedEnd = input.periodEnd ?? (scheduled.ok ? scheduled.data.periodEnd : null);
  const dateWords = plannedEnd
    ? dayMonthWords(plannedEnd, input.timezone ?? "Asia/Manila")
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
      subscriptionId: input.subscriptionId,
      periodEnd: plannedEnd,
      effectiveAt: scheduled.ok ? scheduled.data.effectiveAt : plannedEnd,
    },
  };
}

/**
 * Cancel the live Polar subscription at the end of its paid month. Polar keeps
 * it live until that day. A subscription Polar already holds as set to cancel,
 * cancelled or revoked is not sent to Polar again: the local move is finished
 * instead, so a second press heals a first press that stopped halfway.
 */
export async function cancelTenantSubscription(
  admin: SupabaseClient,
  input: { tenantId: string },
): Promise<Result<SubscriptionCancellation>> {
  const ids = await readTenantPolarIds(admin, input.tenantId);
  if (!ids.ok) return ids;
  if (ids.data.plan === "starter") return fail("no_subscription");

  const finish = async (input2: {
    subscriptionId: string | null;
    customerId: string | null;
    periodEnd: string | null;
  }): Promise<Result<SubscriptionCancellation>> => {
    const applied = await applyCancellation(admin, {
      tenantId: input.tenantId,
      timezone: ids.data.timezone,
      ...input2,
    });
    if (!applied.ok) return applied;
    return {
      ok: true,
      data: {
        subscriptionId: applied.data.subscriptionId ?? "",
        periodEnd: applied.data.periodEnd,
        effectiveAt: applied.data.effectiveAt,
      },
    };
  };

  if (ids.data.subscriptionId) {
    const stored = await readPolarSubscription(ids.data.subscriptionId);
    if (stored.ok) {
      const alreadyEnding =
        stored.data.cancelAtPeriodEnd ||
        stored.data.status === "canceled" ||
        stored.data.status === "revoked";
      if (alreadyEnding) {
        return finish({
          subscriptionId: stored.data.id,
          customerId: stored.data.customerId ?? ids.data.customerId,
          periodEnd: stored.data.currentPeriodEnd ?? ids.data.periodEnd,
        });
      }
    } else if (stored.reason === "not_configured") {
      return configMissing();
    }
  }

  const live = await resolveTenantSubscription(
    admin,
    input.tenantId,
    ids.data,
    input.tenantId,
  );
  if (!live.ok) return live;
  if (!live.data) return noSubscription(admin, input.tenantId);
  if (live.data.cancelAtPeriodEnd) {
    return finish({
      subscriptionId: live.data.subscriptionId,
      customerId: live.data.customerId ?? ids.data.customerId,
      periodEnd: live.data.periodEnd,
    });
  }

  const canceled = await cancelPolarSubscription(live.data.subscriptionId);
  if (!canceled.ok) {
    if (canceled.reason === "not_configured") return configMissing();
    return fail("polar_cancel_failed", canceled.status);
  }

  return finish({
    subscriptionId: canceled.data.id,
    customerId: canceled.data.customerId ?? live.data.customerId,
    periodEnd: canceled.data.currentPeriodEnd ?? live.data.periodEnd,
  });
}

/**
 * Undo a scheduled cancellation before its date. The subscription renews as
 * before, the plan stays, and the scheduled move to Starter is removed.
 */
export async function keepTenantSubscription(
  admin: SupabaseClient,
  input: { tenantId: string },
): Promise<Result<SubscriptionKept>> {
  const ids = await readTenantPolarIds(admin, input.tenantId);
  if (!ids.ok) return ids;
  if (ids.data.plan === "starter") return fail("no_subscription");

  const live = await resolveTenantSubscription(
    admin,
    input.tenantId,
    ids.data,
    input.tenantId,
  );
  if (!live.ok) return live;
  if (!live.data) return noSubscription(admin, input.tenantId);

  const kept = await uncancelPolarSubscription(live.data.subscriptionId);
  if (!kept.ok) {
    if (kept.reason === "not_configured") return configMissing();
    return fail("polar_keep_failed", kept.status);
  }

  const periodEnd = kept.data.currentPeriodEnd ?? live.data.periodEnd;
  await saveTenantPolarIds(admin, input.tenantId, {
    subscriptionId: kept.data.id,
    customerId: kept.data.customerId ?? live.data.customerId,
    periodEnd,
  });

  const scheduled = await query<{ scheduled_plan: string | null } | null>(() =>
    admin
      .from("tenants")
      .select("scheduled_plan")
      .eq("id", input.tenantId)
      .maybeSingle<{ scheduled_plan: string | null }>(),
  );
  const wasCanceled = scheduled.ok && scheduled.data?.scheduled_plan === "starter";
  if (wasCanceled) {
    const cleared = await admin
      .from("tenants")
      .update({
        scheduled_plan: null,
        scheduled_plan_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.tenantId);
    if (cleared.error) return fail("keep_not_saved");
    await recordActivity({
      tenantId: input.tenantId,
      actor: AUTOMATIC_ACTOR,
      action: "plan.changed",
      targetType: "plan",
      targetLabel: PLAN_LABEL[ids.data.plan as keyof typeof PLAN_LABEL] ?? ids.data.plan,
    });
  }

  return {
    ok: true,
    data: { subscriptionId: kept.data.id, plan: ids.data.plan, periodEnd },
  };
}

/**
 * Point Polar at the plan our row will move to, so the next bill is the lower
 * plan. A move to Starter cancels the renewal instead. Nothing is charged now.
 */
export async function alignPolarWithScheduledPlan(
  admin: SupabaseClient,
  tenantId: string,
  plan: "crm_system" | "full_automate" | "starter",
): Promise<Result<{ subscriptionId: string | null; periodEnd: string | null }>> {
  const ids = await readTenantPolarIds(admin, tenantId);
  if (!ids.ok) return ids;
  const live = await resolveTenantSubscription(admin, tenantId, ids.data, tenantId);
  if (!live.ok) return live;
  if (!live.data) return { ok: true, data: { subscriptionId: null, periodEnd: null } };

  if (plan === "starter") {
    const canceled = await cancelPolarSubscription(live.data.subscriptionId);
    if (!canceled.ok) {
      if (canceled.reason === "not_configured") return configMissing();
      return fail("polar_schedule_failed", canceled.status);
    }
    const periodEnd = canceled.data.currentPeriodEnd ?? live.data.periodEnd;
    await saveTenantPolarIds(admin, tenantId, { periodEnd });
    return { ok: true, data: { subscriptionId: canceled.data.id, periodEnd } };
  }

  const product = await polarPlanProduct(plan);
  if (!product.ok) {
    if (product.reason === "not_configured") return configMissing();
    return fail("polar_schedule_failed", product.status);
  }
  const changed = await changePolarSubscription({
    subscriptionId: live.data.subscriptionId,
    productId: product.data.id,
    proration: "next_period",
  });
  if (!changed.ok) {
    if (changed.reason === "not_configured") return configMissing();
    return fail("polar_schedule_failed", changed.status);
  }
  // The date on the card is Polar's own period end, so the move lands on the
  // day Polar bills, not on a date this app counted out.
  const periodEnd = changed.data.pendingUpdate?.appliesAt ?? changed.data.currentPeriodEnd ?? live.data.periodEnd;
  await saveTenantPolarIds(admin, tenantId, { periodEnd });
  return { ok: true, data: { subscriptionId: changed.data.id, periodEnd } };
}

/**
 * Undo a scheduled down-move. Polar drops the change it holds for the next
 * cycle first, because Polar keeps that change in its own field and the plan
 * stays with the higher price until the row is cleared too.
 */
export async function clearScheduledDownMove(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<{ plan: string; scheduledAt: string | null }>> {
  const row = await query<{
    plan: string;
    scheduled_plan: string | null;
    scheduled_plan_at: string | null;
  } | null>(() =>
    admin
      .from("tenants")
      .select("plan, scheduled_plan, scheduled_plan_at")
      .eq("id", tenantId)
      .maybeSingle<{
        plan: string;
        scheduled_plan: string | null;
        scheduled_plan_at: string | null;
      }>(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: false, error: new AppError("CRM_TENANT_NOT_FOUND") };

  const lower = (plan: string | null): plan is "crm_system" | "full_automate" =>
    (plan === "crm_system" || plan === "full_automate") &&
    planRank(plan) < planRank(row.data!.plan);

  const live = await resolveTenantSubscription(admin, tenantId);
  if (!live.ok) return live;
  const polarPending = live.data?.pendingUpdate ?? null;

  // The change may live only at Polar, for example when it was made on the
  // Polar dashboard, so Polar's own pending update is a real schedule too.
  let scheduled = lower(row.data.scheduled_plan) ? row.data.scheduled_plan : null;
  if (!scheduled && polarPending?.productId) {
    const mapping = await resolvePolarProduct(polarPending.productId);
    if (mapping?.kind === "plan_upgrade" && lower(mapping.plan)) scheduled = mapping.plan;
  }
  if (!scheduled) return fail("not_scheduled");

  if (live.data && polarPending) {
    const dropped = await clearPolarPendingUpdate(live.data.subscriptionId);
    if (!dropped.ok) {
      if (dropped.reason === "not_configured") return configMissing();
      return fail("polar_stay_failed", dropped.status);
    }
    // Polar still holds the change, so the row keeps it rather than pretend.
    if (dropped.data.pendingUpdate) return fail("polar_stay_failed", 409);
  }

  if (row.data.scheduled_plan) {
    const cleared = await admin
      .from("tenants")
      .update({
        scheduled_plan: null,
        scheduled_plan_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", tenantId)
      .eq("scheduled_plan", row.data.scheduled_plan);
    if (cleared.error) return fail("stay_not_saved");
  }

  await recordActivity({
    tenantId,
    actor: AUTOMATIC_ACTOR,
    action: "plan.changed",
    targetType: "plan",
    targetLabel: PLAN_LABEL[row.data.plan as keyof typeof PLAN_LABEL] ?? row.data.plan,
  });

  return {
    ok: true,
    data: {
      plan: row.data.plan,
      scheduledAt: row.data.scheduled_plan_at ?? polarPending?.appliesAt ?? null,
    },
  };
}
