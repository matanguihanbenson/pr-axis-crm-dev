import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, databaseErrorDetail } from "@/lib/errors";
import {
  findPolarCustomerIdByExternalId,
  findPolarSubscriptionByCustomer,
  readPolarSubscription,
} from "@/lib/payments/polar";
import { query, type Result } from "./result";

export type TenantPolarIds = {
  plan: string;
  subscriptionId: string | null;
  customerId: string | null;
  periodEnd: string | null;
};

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
  } | null>(() =>
    admin
      .from("tenants")
      .select("plan, polar_subscription_id, polar_customer_id, plan_period_end")
      .eq("id", tenantId)
      .maybeSingle<{
        plan: string;
        polar_subscription_id: string | null;
        polar_customer_id: string | null;
        plan_period_end: string | null;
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
 * Find the business's live subscription. A stored id is read back from Polar;
 * when only the customer is known, the live subscription is looked up once and
 * stored, so the next call is a plain read.
 */
export async function resolveTenantSubscription(
  admin: SupabaseClient,
  tenantId: string,
  known?: TenantPolarIds,
  externalCustomerId?: string,
): Promise<Result<{ subscriptionId: string; customerId: string | null; periodEnd: string | null } | null>> {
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
    if (live.reason === "not_configured") {
      return { ok: false, error: new AppError("CRM_CONFIG_MISSING", { detail: { reason: "polar" } }) };
    }
    return { ok: true, data: null };
  }

  let customerId = ids.data.customerId;
  if (!customerId && externalCustomerId) {
    const customer = await findPolarCustomerIdByExternalId(externalCustomerId);
    if (customer.ok && customer.data) {
      customerId = customer.data;
      await saveTenantPolarIds(admin, tenantId, { customerId });
    }
  }
  if (!customerId) return { ok: true, data: null };

  const found = await findPolarSubscriptionByCustomer(customerId);
  if (!found.ok) {
    if (found.reason === "not_configured") {
      return { ok: false, error: new AppError("CRM_CONFIG_MISSING", { detail: { reason: "polar" } }) };
    }
    return { ok: true, data: null };
  }
  if (!found.data) return { ok: true, data: null };

  await saveTenantPolarIds(admin, tenantId, {
    subscriptionId: found.data.id,
    customerId: found.data.customerId ?? customerId,
    periodEnd: found.data.currentPeriodEnd,
  });
  return {
    ok: true,
    data: {
      subscriptionId: found.data.id,
      customerId: found.data.customerId ?? customerId,
      periodEnd: found.data.currentPeriodEnd,
    },
  };
}
